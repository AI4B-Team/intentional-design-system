import { adminClient } from "../_shared/esign-auth.ts";
import {
  assertOrgDocumentPath,
  assertRecipientsTurn,
  EsignRecipient,
  ESIGN_BUCKET,
  loadTokenContext,
  logEvent,
  organizationName,
  requestAudit,
  SIGNED_URL_SECONDS,
} from "../_shared/esign-core.ts";
import { errorResponse, esignCorsHeaders, EsignError, jsonResponse } from "../_shared/esign-http.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: esignCorsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);
  try {
    const body = await req.json() as { token?: string };
    const admin = adminClient();
    const { recipient, envelope } = await loadTokenContext(admin, body.token);
    const { data: recipientData, error: recipientError } = await admin.from("esign_recipients").select("*").eq("envelope_id", envelope.id);
    if (recipientError) throw new EsignError(500, "recipients_load_failed");
    assertRecipientsTurn(envelope, recipient, (recipientData ?? []) as EsignRecipient[]);
    assertOrgDocumentPath(envelope.source_pdf_path, envelope.organization_id);

    const [{ data: ownFields, error: ownError }, { data: displayFields, error: displayError }, { data: pdf, error: pdfError }] = await Promise.all([
      admin.from("esign_fields").select("*").eq("envelope_id", envelope.id).eq("recipient_id", recipient.id).order("page"),
      admin.from("esign_fields").select("*").eq("envelope_id", envelope.id).neq("recipient_id", recipient.id).not("filled_at", "is", null),
      admin.storage.from(ESIGN_BUCKET).createSignedUrl(envelope.source_pdf_path, SIGNED_URL_SECONDS),
    ]);
    if (ownError || displayError || pdfError || !pdf) throw new EsignError(500, "signing_session_load_failed");

    const audit = requestAudit(req);
    const { error: viewError } = await admin.rpc("record_esign_view", {
      p_recipient_id: recipient.id, p_ip: audit.ip, p_user_agent: audit.userAgent,
    });
    if (viewError) throw new EsignError(500, "view_update_failed");
    const visibleFields = await Promise.all((displayFields ?? []).map(async (field) => {
      if ((field.type === "signature" || field.type === "initials") && field.value) {
        assertOrgDocumentPath(field.value, envelope.organization_id);
        const { data, error } = await admin.storage.from(ESIGN_BUCKET).createSignedUrl(field.value, SIGNED_URL_SECONDS);
        if (error || !data) throw new EsignError(500, "signature_preview_failed");
        return { ...field, value: null, image_url: data.signedUrl };
      }
      return field;
    }));

    const recipientNames = new Map(((recipientData ?? []) as EsignRecipient[]).map((item) => [item.id, { name: item.name, role: item.role }]));
    return jsonResponse({
      envelope: { id: envelope.id, title: envelope.title, message: envelope.message, page_count: envelope.page_count, expires_at: envelope.expires_at },
      organization_name: await organizationName(admin, envelope.organization_id),
      recipient: { id: recipient.id, name: recipient.name, email: recipient.email, role: recipient.role, routing_order: recipient.routing_order },
      fields: ownFields ?? [],
      completed_fields: visibleFields.map((field) => ({ ...field, recipient: recipientNames.get(field.recipient_id) ?? null })),
      pdf_url: pdf.signedUrl,
      pdf_url_expires_in: SIGNED_URL_SECONDS,
    });
  } catch (error) {
    return errorResponse(error);
  }
});
