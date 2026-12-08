import { PDFDocument } from "npm:pdf-lib@1.17.1";
import { validatePdfBytes, validatePageCount, validateRecipientCount } from "../_shared/esign-limits.ts";
import { authenticateSender } from "../_shared/esign-auth.ts";
import {
  assertOrgDocumentPath,
  currentRoutingGroup,
  dispatchRoutingGroup,
  EsignEnvelope,
  EsignField,
  EsignRecipient,
  ESIGN_BUCKET,
  logEvent,
  organizationName,
} from "../_shared/esign-core.ts";
import { applySenderAutoSignature, completeEnvelope } from "../_shared/esign-self-sign.ts";
import { errorResponse, esignCorsHeaders, EsignError, jsonResponse } from "../_shared/esign-http.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: esignCorsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);
  try {
    const body = await req.json() as { envelope_id?: string; organization_id?: string };
    const { admin, userId, organizationId } = await authenticateSender(req, body.organization_id);
    if (!body.envelope_id) throw new EsignError(400, "envelope_id_required");
    const { data: envelopeData, error: envelopeError } = await admin.from("esign_envelopes")
      .select("*").eq("id", body.envelope_id).eq("organization_id", organizationId).maybeSingle();
    if (envelopeError || !envelopeData) throw new EsignError(404, "envelope_not_found");
    const envelope = envelopeData as EsignEnvelope;
    if (envelope.status !== "draft") throw new EsignError(409, "envelope_already_sent");
    assertOrgDocumentPath(envelope.source_pdf_path, organizationId);
    if (envelope.source_pdf_path !== `${organizationId}/envelopes/${envelope.id}/original.pdf`) throw new EsignError(400, "invalid_document_path", "Save the PDF in this envelope before sending.");
    const { data: pdfBlob, error: pdfError } = await admin.storage.from(ESIGN_BUCKET).download(envelope.source_pdf_path);
    if (pdfError || !pdfBlob) throw new EsignError(400, "source_pdf_missing");
    if (pdfBlob.size > 25 * 1024 * 1024) throw new EsignError(413, "pdf_too_large");
    const bytes = new Uint8Array(await pdfBlob.arrayBuffer());
    validatePdfBytes(bytes);
    let pdf: PDFDocument;
    try { pdf = await PDFDocument.load(bytes); } catch { throw new EsignError(400, "invalid_pdf"); }
    validatePageCount(pdf.getPageCount());
    if (pdf.getPageCount() !== envelope.page_count) throw new EsignError(400, "pdf_page_count_mismatch");

    const [{ data: recipientData, error: recipientError }, { data: fieldData, error: fieldError }, { data: authUser }] = await Promise.all([
      admin.from("esign_recipients").select("*").eq("envelope_id", envelope.id).order("routing_order"),
      admin.from("esign_fields").select("*").eq("envelope_id", envelope.id),
      admin.auth.admin.getUserById(userId),
    ]);
    if (recipientError || fieldError) throw new EsignError(500, "envelope_load_failed");
    let recipients = (recipientData ?? []) as EsignRecipient[];
    let fields = (fieldData ?? []) as EsignField[];
    const senderEmail = authUser?.user?.email;
    if (!senderEmail) throw new EsignError(400, "sender_email_required");
    const senderName = String(authUser?.user?.user_metadata?.full_name || senderEmail.split("@")[0]);
    let senderRecipient = recipients.find((recipient) => recipient.is_sender);
    if (recipients.filter((recipient) => recipient.is_sender).length > 1) throw new EsignError(400, "multiple_sender_recipients");

    if (envelope.self_sign_mode === "none" && senderRecipient) throw new EsignError(400, "unexpected_sender_recipient");
    if (envelope.self_sign_mode !== "none" && !senderRecipient) {
      const routingOrder = envelope.self_sign_mode === "auto" ? 1 : Math.max(0, ...recipients.map((recipient) => recipient.routing_order)) + 1;
      const { data, error } = await admin.from("esign_recipients").insert({
        envelope_id: envelope.id,
        organization_id: organizationId,
        name: senderName,
        email: senderEmail,
        role: "signer",
        routing_order: routingOrder,
        is_sender: true,
      }).select("*").single();
      if (error || !data) throw new EsignError(500, "sender_recipient_create_failed", error?.message);
      senderRecipient = data as EsignRecipient;
      recipients.push(senderRecipient);
    }
    if (senderRecipient && senderRecipient.email.toLowerCase() !== senderEmail.toLowerCase()) {
      throw new EsignError(403, "sender_recipient_email_mismatch");
    }

    validateRecipientCount(recipients.length);
    if (fields.some(field => field.page > pdf.getPageCount())) throw new EsignError(400, "invalid_field_page");
    const participants = recipients.filter((recipient) => recipient.role !== "cc");
    if (participants.length === 0) throw new EsignError(400, "signer_required");
    if (recipients.some((recipient) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.email))) throw new EsignError(400, "invalid_recipient_email", "Every recipient needs a valid email before sending.");
    const missingSignature = participants.find((participant) => !fields.some((field) => field.recipient_id === participant.id && field.type === "signature"));
    if (missingSignature) throw new EsignError(400, "signature_field_required", `${missingSignature.email} needs a signature field`);
    if (envelope.expires_at && new Date(envelope.expires_at).getTime() <= Date.now()) throw new EsignError(400, "envelope_expired");

    if (envelope.self_sign_mode === "auto" && senderRecipient) {
      const senderId = senderRecipient.id;
      await applySenderAutoSignature({
        admin,
        req,
        envelope,
        recipient: senderRecipient,
        fields: fields.filter((field) => field.recipient_id === senderId),
        userId,
        fallbackName: senderName,
      });
      recipients = recipients.map((recipient) => recipient.id === senderId ? { ...recipient, status: "signed" } : recipient);
      fields = fields.map((field) => field.recipient_id === senderId ? { ...field, filled_at: new Date().toISOString() } : field);
    }

    const current = currentRoutingGroup(recipients, envelope.signing_order);
    const sentAt = new Date().toISOString();
    const nextStatus = current.length > 0 ? "sent" : "in_progress";
    const { error: updateError } = await admin.from("esign_envelopes").update({ status: nextStatus, sent_at: sentAt }).eq("id", envelope.id);
    if (updateError) throw new EsignError(500, "envelope_update_failed", updateError.message);
    const sentEnvelope = { ...envelope, status: nextStatus, sent_at: sentAt } as EsignEnvelope;
    const dispatch = current.length > 0 ? await dispatchRoutingGroup({
      admin,
      req,
      envelope: sentEnvelope,
      recipients: current,
      orgName: await organizationName(admin, organizationId),
      kind: "send",
    }) : { links: [], emailNotConfigured: false, emailResults: [] };
    await logEvent(admin, {
      envelopeId: envelope.id,
      eventType: "sent",
      actorEmail: senderEmail,
      metadata: { sender_user_id: userId, signing_order: envelope.signing_order, self_sign_mode: envelope.self_sign_mode },
    });

    if (current.length === 0) {
      const completion = await completeEnvelope(admin, envelope.id);
      return jsonResponse({ ok: true, envelope_id: envelope.id, status: "completed", signing_links: [], email_not_configured: completion.email_not_configured ?? false });
    }
    return jsonResponse({
      ok: true,
      envelope_id: envelope.id,
      status: "sent",
      signing_links: dispatch.links,
      email_not_configured: dispatch.emailNotConfigured,
      email_results: dispatch.emailResults,
    });
  } catch (error) {
    return errorResponse(error);
  }
});
