import { adminClient, senderEmail } from "../_shared/esign-auth.ts";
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
  sha256Hex,
  notifySenderAndRecipients,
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
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).length > 3_000_000) throw new EsignError(413, "request_too_large");
    const body = JSON.parse(rawBody) as { token?: string; consent?: boolean; values?: unknown; images?: unknown };
    if (body.consent !== true) throw new EsignError(400, "consent_required");
    const admin = adminClient();
    const context = await loadTokenContext(admin, body.token);
    const { recipient, envelope } = context;
    const { data: allRecipientData, error: allRecipientError } = await admin.from("esign_recipients").select("*").eq("envelope_id", envelope.id);
    if (allRecipientError) throw new EsignError(500, "recipients_load_failed");
    assertRecipientsTurn(envelope, recipient, (allRecipientData ?? []) as EsignRecipient[]);
    const { data: fieldData, error: fieldError } = await admin.from("esign_fields").select("*").eq("envelope_id", envelope.id).eq("recipient_id", recipient.id);
    if (fieldError) throw new EsignError(500, "fields_load_failed");
    const fields = (fieldData ?? []) as EsignField[];
    const prepared = prepareFieldValues({ fields, recipient, values: body.values ?? {}, images: body.images ?? {} });
    const submissionId = crypto.randomUUID();
    const committedValues: Array<{ field_id: string; value: string }> = [];
    let signatureImagePath: string | null = null;

    for (const item of prepared) {
      const field = fields.find((candidate) => candidate.id === item.fieldId);
      if (!field) throw new EsignError(400, "unknown_field");
      let value = item.value;
      if (item.png) {
        const path = `${envelope.organization_id}/${envelope.id}/${recipient.id}/${submissionId}/${field.id}.png`;
        const { error: uploadError } = await admin.storage.from(ESIGN_BUCKET).upload(path, item.png, { contentType: "image/png", upsert: false });
        if (uploadError) throw new EsignError(500, "signature_upload_failed", uploadError.message);
        value = path;
        if (!signatureImagePath || field.type === "signature") signatureImagePath = path;
      }
      committedValues.push({ field_id: field.id, value });
    }
    const audit = requestAudit(req);
    const { data: committed, error: commitError } = await admin.rpc("commit_esign_signature", {
      p_recipient: recipient.id, p_hash: await sha256Hex(String(body.token)), p_values: committedValues,
      p_ip: audit.ip, p_user_agent: audit.userAgent, p_signature_path: signatureImagePath,
    });
    if (commitError) throw new EsignError(500, "signature_commit_failed", commitError.message);
    if (!committed) throw new EsignError(409, "signature_already_submitted_or_closed");
    const senderNotificationUnavailable = await notifySenderAndRecipients({
      admin, envelope, recipients: [], senderEmail: await senderEmail(admin, envelope.created_by),
      heading: "Recipient signed", detail: `${recipient.name} signed “${envelope.title}”.`,
    });

    const { data: refreshedData } = await admin.from("esign_recipients").select("*").eq("envelope_id", envelope.id);
    const refreshed = (refreshedData ?? []) as EsignRecipient[];
    const remaining = refreshed.filter((item) => item.role !== "cc" && item.status !== "signed");
    if (remaining.length === 0) {
      const completion = await completeEnvelope(admin, envelope.id);
      return jsonResponse({ ok: true, status: "completed", email_not_configured: senderNotificationUnavailable || (completion.email_not_configured ?? false) });
    }

    let emailNotConfigured = senderNotificationUnavailable;
    if (envelope.signing_order === "sequential") {
      const next = currentRoutingGroup(refreshed, envelope.signing_order).filter((item) => item.status === "pending");
      if (next.length > 0) {
        const dispatch = await dispatchRoutingGroup({ admin, req, envelope: { ...envelope, status: "in_progress" }, recipients: next, orgName: await organizationName(admin, envelope.organization_id), kind: "send" });
        emailNotConfigured ||= dispatch.emailNotConfigured;
      }
    }
    return jsonResponse({ ok: true, status: "in_progress", email_not_configured: emailNotConfigured });
  } catch (error) {
    return errorResponse(error);
  }
});
