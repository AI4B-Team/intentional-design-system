import { adminClient, senderEmail } from "../_shared/esign-auth.ts";
import { EsignRecipient, loadTokenContext, logEvent, notifySenderAndRecipients, requestAudit } from "../_shared/esign-core.ts";
import { errorResponse, esignCorsHeaders, EsignError, jsonResponse } from "../_shared/esign-http.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: esignCorsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);
  try {
    const body = await req.json() as { token?: string; reason?: string };
    const reason = body.reason?.trim();
    if (!reason || reason.length > 2000) throw new EsignError(400, "decline_reason_required");
    const admin = adminClient();
    const { recipient, envelope } = await loadTokenContext(admin, body.token);
    const now = new Date().toISOString();
    const { error: recipientError } = await admin.from("esign_recipients").update({
      status: "declined",
      declined_at: now,
      decline_reason: reason,
      access_token_hash: null,
      token_expires_at: null,
    }).eq("id", recipient.id);
    if (recipientError) throw new EsignError(500, "recipient_update_failed");
    const { error: envelopeError } = await admin.from("esign_envelopes").update({ status: "declined" }).eq("id", envelope.id);
    if (envelopeError) throw new EsignError(500, "envelope_update_failed");
    await admin.from("esign_recipients").update({ access_token_hash: null, token_expires_at: null }).eq("envelope_id", envelope.id);
    const audit = requestAudit(req);
    await logEvent(admin, { envelopeId: envelope.id, recipientId: recipient.id, eventType: "declined", actorEmail: recipient.email, ...audit, metadata: { reason } });
    const { data } = await admin.from("esign_recipients").select("*").eq("envelope_id", envelope.id);
    const emailNotConfigured = await notifySenderAndRecipients({
      admin,
      envelope: { ...envelope, status: "declined" },
      recipients: (data ?? []) as EsignRecipient[],
      senderEmail: await senderEmail(admin, envelope.created_by),
      heading: "Signature request declined",
      detail: `${recipient.name} declined “${envelope.title}”. Reason: ${reason}`,
    });
    return jsonResponse({ ok: true, status: "declined", email_not_configured: emailNotConfigured });
  } catch (error) {
    return errorResponse(error);
  }
});
