import { adminClient } from "../_shared/esign-auth.ts";
import {
  assertRecipientsTurn,
  currentRoutingGroup,
  dispatchRoutingGroup,
  EsignField,
  EsignRecipient,
  ESIGN_BUCKET,
  loadTokenContext,
  logEvent,
  organizationName,
  requestAudit,
} from "../_shared/esign-core.ts";
import { prepareFieldValues } from "../_shared/esign-fields.ts";
import { completeEnvelope } from "../_shared/esign-self-sign.ts";
import { errorResponse, esignCorsHeaders, EsignError, jsonResponse } from "../_shared/esign-http.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: esignCorsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);
  try {
    const contentLength = Number(req.headers.get("content-length") ?? 0);
    if (contentLength > 3_000_000) throw new EsignError(413, "request_too_large");
    const body = await req.json() as { token?: string; consent?: boolean; values?: unknown; images?: unknown };
    if (body.consent !== true) throw new EsignError(400, "consent_required");
    const admin = adminClient();
    let context;
    try { context = await loadTokenContext(admin, body.token); }
    catch (error) {
      if (error instanceof EsignError && error.code === "recipient_signed" && typeof body.token === "string") {
        const { sha256Hex } = await import("../_shared/esign-core.ts");
        const { data: signed } = await admin.from("esign_recipients").select("envelope_id").eq("access_token_hash", await sha256Hex(body.token)).eq("status", "signed").maybeSingle();
        if (signed) {
          const { data: pending } = await admin.from("esign_recipients").select("id").eq("envelope_id", signed.envelope_id).neq("role", "cc").neq("status", "signed").limit(1);
          if (pending?.length === 0) { const completion = await completeEnvelope(admin, signed.envelope_id); return jsonResponse({ ok: true, status: "completed", email_not_configured: completion.email_not_configured ?? false }); }
        }
      }
      throw error;
    }
    const { recipient, envelope } = context;
    const { data: allRecipientData, error: allRecipientError } = await admin.from("esign_recipients").select("*").eq("envelope_id", envelope.id);
    if (allRecipientError) throw new EsignError(500, "recipients_load_failed");
    assertRecipientsTurn(envelope, recipient, (allRecipientData ?? []) as EsignRecipient[]);
    const { data: fieldData, error: fieldError } = await admin.from("esign_fields").select("*").eq("envelope_id", envelope.id).eq("recipient_id", recipient.id);
    if (fieldError) throw new EsignError(500, "fields_load_failed");
    const fields = (fieldData ?? []) as EsignField[];
    const prepared = prepareFieldValues({ fields, recipient, values: body.values ?? {}, images: body.images ?? {} });
    const now = new Date().toISOString();
    let signatureImagePath: string | null = null;

    for (const item of prepared) {
      const field = fields.find((candidate) => candidate.id === item.fieldId);
      if (!field) throw new EsignError(400, "unknown_field");
      let value = item.value;
      if (item.png) {
        const path = `${envelope.organization_id}/${envelope.id}/${recipient.id}/${field.id}.png`;
        const { error: uploadError } = await admin.storage.from(ESIGN_BUCKET).upload(path, item.png, { contentType: "image/png", upsert: true });
        if (uploadError) throw new EsignError(500, "signature_upload_failed", uploadError.message);
        value = path;
        if (!signatureImagePath || field.type === "signature") signatureImagePath = path;
      }
      const { error: updateError } = await admin.from("esign_fields").update({ value, filled_at: now }).eq("id", field.id).eq("recipient_id", recipient.id);
      if (updateError) throw new EsignError(500, "field_update_failed", updateError.message);
    }

    const audit = requestAudit(req);
    const { error: recipientUpdateError } = await admin.from("esign_recipients").update({
      status: "signed",
      signed_at: now,
      consent_at: now,
      signer_ip: audit.ip,
      signer_user_agent: audit.userAgent,
      signature_image_path: signatureImagePath,
    }).eq("id", recipient.id);
    if (recipientUpdateError) throw new EsignError(500, "recipient_update_failed", recipientUpdateError.message);
    await admin.from("esign_envelopes").update({ status: "in_progress" }).eq("id", envelope.id);
    await logEvent(admin, { envelopeId: envelope.id, recipientId: recipient.id, eventType: "consent_given", actorEmail: recipient.email, ...audit, metadata: { consent: "ESIGN/UETA", consented_at: now } });
    await logEvent(admin, { envelopeId: envelope.id, recipientId: recipient.id, eventType: "field_filled", actorEmail: recipient.email, ...audit, metadata: { field_ids: prepared.map((item) => item.fieldId) } });
    await logEvent(admin, { envelopeId: envelope.id, recipientId: recipient.id, eventType: "signed", actorEmail: recipient.email, ...audit });

    const { data: refreshedData } = await admin.from("esign_recipients").select("*").eq("envelope_id", envelope.id);
    const refreshed = (refreshedData ?? []) as EsignRecipient[];
    const remaining = refreshed.filter((item) => item.role !== "cc" && item.status !== "signed");
    if (remaining.length === 0) {
      const completion = await completeEnvelope(admin, envelope.id);
      return jsonResponse({ ok: true, status: "completed", email_not_configured: completion.email_not_configured ?? false });
    }

    let emailNotConfigured = false;
    if (envelope.signing_order === "sequential") {
      const next = currentRoutingGroup(refreshed, envelope.signing_order).filter((item) => item.status === "pending");
      if (next.length > 0) {
        const dispatch = await dispatchRoutingGroup({ admin, req, envelope: { ...envelope, status: "in_progress" }, recipients: next, orgName: await organizationName(admin, envelope.organization_id), kind: "send" });
        emailNotConfigured = dispatch.emailNotConfigured;
      }
    }
    return jsonResponse({ ok: true, status: "in_progress", email_not_configured: emailNotConfigured });
  } catch (error) {
    return errorResponse(error);
  }
});
