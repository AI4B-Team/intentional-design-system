import { processOrgDue } from "../_shared/esign-processing.ts";
import { authenticateSender, senderEmail } from "../_shared/esign-auth.ts";
import {
  currentRoutingGroup,
  dispatchRoutingGroup,
  EsignEnvelope,
  EsignRecipient,
  ESIGN_BUCKET,
  logEvent,
  notifySenderAndRecipients,
  organizationName,
  rotateRecipientToken,
  assertRecipientsTurn,
  SIGNED_URL_SECONDS,
} from "../_shared/esign-core.ts";
import { appOrigin, errorResponse, esignCorsHeaders, EsignError, jsonResponse } from "../_shared/esign-http.ts";
import { saveDraft, saveTemplateFromEnvelope, type SaveDraftInput } from "../_shared/esign-draft.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: esignCorsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);
  try {
    const body = await req.json() as { action?: string; envelope_id?: string; organization_id?: string; reason?: string; document?: string; draft?: SaveDraftInput; name?: string; description?: string; category?: string; recipient_id?: string };
    const { admin, organizationId, userId } = await authenticateSender(req, body.organization_id);
    if (body.action === "process_due") return jsonResponse({ ok: true, ...await processOrgDue(admin, req, organizationId) });
    if (body.action === "save_draft") {
      if (!body.draft) throw new EsignError(400, "draft_required");
      const envelopeId = await saveDraft(admin, userId, organizationId, body.draft);
      return jsonResponse({ ok: true, envelope_id: envelopeId, status: "draft" });
    }
    if (!body.envelope_id) throw new EsignError(400, "envelope_id_required");
    const { data: envelopeData, error: envelopeError } = await admin.from("esign_envelopes").select("*").eq("id", body.envelope_id).eq("organization_id", organizationId).maybeSingle();
    if (envelopeError || !envelopeData) throw new EsignError(404, "envelope_not_found");
    const envelope = envelopeData as EsignEnvelope;
    const { data: recipientData, error: recipientError } = await admin.from("esign_recipients").select("*").eq("envelope_id", envelope.id).order("routing_order");
    if (recipientError) throw new EsignError(500, "recipients_load_failed");
    const recipients = (recipientData ?? []) as EsignRecipient[];

    if (body.action === "save_template") {
      const templateId = await saveTemplateFromEnvelope(admin, userId, organizationId, envelope.id, body.name ?? "", body.description ?? "", body.category ?? "other");
      return jsonResponse({ ok: true, template_id: templateId });
    }

    if (body.action === "self_sign_link") {
      if (!["sent", "in_progress"].includes(envelope.status)) throw new EsignError(409, "envelope_not_active");
      if (envelope.created_by !== userId || envelope.self_sign_mode !== "manual") throw new EsignError(403, "self_sign_not_allowed");
      const recipient = recipients.find((item) => item.is_sender);
      if (!recipient) throw new EsignError(404, "sender_recipient_not_found");
      assertRecipientsTurn(envelope, recipient, recipients);
      const { token } = await rotateRecipientToken(admin, recipient, envelope);
      return jsonResponse({ ok: true, signing_url: `${appOrigin(req)}/sign/${token}`, recipient_id: recipient.id });
    }

    if (body.action === "resend" || body.action === "remind") {
      if (!["sent", "in_progress"].includes(envelope.status)) throw new EsignError(409, "envelope_not_active");
      const currentGroup = currentRoutingGroup(recipients, envelope.signing_order);
      const current = body.recipient_id ? currentGroup.filter(item => item.id === body.recipient_id) : currentGroup;
      if (body.recipient_id && current.length === 0) throw new EsignError(403, "not_recipients_turn");
      if (current.length === 0) throw new EsignError(409, "no_current_recipients");
      const kind = body.action === "remind" ? "remind" : "resend";
      const dispatch = await dispatchRoutingGroup({ admin, req, envelope, recipients: current, orgName: await organizationName(admin, organizationId), kind });
      if (kind === "remind" && !dispatch.emailNotConfigured) {
        const { error } = await admin.from("esign_envelopes").update({ last_reminder_at: new Date().toISOString() }).eq("id", envelope.id).in("status", ["sent", "in_progress"]);
        if (error) throw new EsignError(500, "reminder_timestamp_failed");
      }
      return jsonResponse({ ok: true, signing_links: dispatch.links, email_not_configured: dispatch.emailNotConfigured, email_results: dispatch.emailResults });
    }

    if (body.action === "void") {
      const reason = body.reason?.trim();
      if (!reason || reason.length > 2000) throw new EsignError(400, "void_reason_required");
      if (["completed", "voided"].includes(envelope.status)) throw new EsignError(409, "envelope_not_voidable");
      const voidedAt = new Date().toISOString();
      const { data: voided, error } = await admin.from("esign_envelopes").update({ status: "voided", voided_at: voidedAt, void_reason: reason }).eq("id", envelope.id).in("status", ["draft", "sent", "in_progress", "declined", "expired"]).select("id").maybeSingle();
      if (error) throw new EsignError(500, "envelope_update_failed");
      if (!voided) throw new EsignError(409, "envelope_not_voidable");

      await logEvent(admin, { envelopeId: envelope.id, eventType: "voided", metadata: { reason } });
      const emailNotConfigured = await notifySenderAndRecipients({
        admin,
        envelope: { ...envelope, status: "voided" },
        recipients,
        senderEmail: null,
        heading: "Signature request voided",
        detail: `“${envelope.title}” was voided. Reason: ${reason}`,
      });
      return jsonResponse({ ok: true, status: "voided", email_not_configured: emailNotConfigured });
    }

    if (body.action === "download") {
      const document = body.document ?? "original";
      const path = document === "original" ? envelope.source_pdf_path : document === "completed" ? envelope.completed_pdf_path : document === "certificate" ? envelope.certificate_pdf_path : null;
      if (!path) throw new EsignError(400, "document_not_available");
      const { data, error } = await admin.storage.from(ESIGN_BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS);
      if (error || !data) throw new EsignError(404, "document_not_found");
      await logEvent(admin, { envelopeId: envelope.id, eventType: "downloaded", metadata: { document } });
      return jsonResponse({ ok: true, download_url: data.signedUrl, expires_in: SIGNED_URL_SECONDS });
    }
    throw new EsignError(400, "invalid_action");
  } catch (error) {
    return errorResponse(error);
  }
});
