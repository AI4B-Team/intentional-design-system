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
  rotateRecipientToken,
} from "../_shared/esign-core.ts";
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
    const { data: pdfUrl, error: pdfError } = await admin.storage.from(ESIGN_BUCKET).createSignedUrl(envelope.source_pdf_path, 60);
    if (pdfError || !pdfUrl) throw new EsignError(400, "source_pdf_missing");

    const [{ data: recipientData, error: recipientError }, { data: fieldData, error: fieldError }] = await Promise.all([
      admin.from("esign_recipients").select("*").eq("envelope_id", envelope.id).order("routing_order"),
      admin.from("esign_fields").select("*").eq("envelope_id", envelope.id),
    ]);
    if (recipientError || fieldError) throw new EsignError(500, "envelope_load_failed");
    const recipients = (recipientData ?? []) as EsignRecipient[];
    const fields = (fieldData ?? []) as EsignField[];
    const signers = recipients.filter((recipient) => recipient.role === "signer");
    if (signers.length === 0) throw new EsignError(400, "signer_required");
    const missingSignature = signers.find((signer) => !fields.some((field) => field.recipient_id === signer.id && field.type === "signature"));
    if (missingSignature) throw new EsignError(400, "signature_field_required", `${missingSignature.email} needs a signature field`);
    if (envelope.expires_at && new Date(envelope.expires_at).getTime() <= Date.now()) throw new EsignError(400, "envelope_expired");

    const current = currentRoutingGroup(recipients, envelope.signing_order);
    const currentIds = new Set(current.map((recipient) => recipient.id));
    for (const recipient of recipients.filter((item) => item.role !== "cc" && !currentIds.has(item.id))) {
      await rotateRecipientToken(admin, recipient, envelope);
    }
    const sentAt = new Date().toISOString();
    const { error: updateError } = await admin.from("esign_envelopes").update({ status: "sent", sent_at: sentAt }).eq("id", envelope.id);
    if (updateError) throw new EsignError(500, "envelope_update_failed", updateError.message);
    const dispatch = await dispatchRoutingGroup({
      admin,
      req,
      envelope: { ...envelope, status: "sent", sent_at: sentAt },
      recipients: current,
      orgName: await organizationName(admin, organizationId),
      kind: "send",
    });
    await logEvent(admin, {
      envelopeId: envelope.id,
      eventType: "sent",
      actorEmail: null,
      metadata: { sender_user_id: userId, signing_order: envelope.signing_order },
    });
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
