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

    const now = new Date().toISOString();
    const { data: recentView } = await admin.from("esign_events").select("id, created_at")
      .eq("envelope_id", envelope.id).eq("recipient_id", recipient.id).eq("event_type", "viewed")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    const isDuplicateReload = recentView?.created_at && Date.now() - new Date(recentView.created_at).getTime() < 30_000;
    if (!isDuplicateReload) {
      const firstView = !recipient.viewed_at;
      const { error: viewError } = await admin.from("esign_recipients").update({
        status: "viewed",
        viewed_at: recipient.viewed_at ?? now,
        last_viewed_at: now,
        view_count: (recipient.view_count ?? 0) + 1,
      }).eq("id", recipient.id);
      if (viewError) throw new EsignError(500, "view_update_failed");
      const audit = requestAudit(req);
      await logEvent(admin, {
        envelopeId: envelope.id,
        recipientId: recipient.id,
        eventType: "viewed",
        actorEmail: recipient.email,
        ...audit,
        metadata: { first_view: firstView },
      });
      await admin.from("esign_envelopes").update({ status: "in_progress" }).eq("id", envelope.id).eq("status", "sent");
    }

    const recipientNames = new Map(((recipientData ?? []) as EsignRecipient[]).map((item) => [item.id, { name: item.name, role: item.role }]));
    return jsonResponse({
      envelope: { id: envelope.id, title: envelope.title, message: envelope.message, page_count: envelope.page_count, expires_at: envelope.expires_at },
      organization_name: await organizationName(admin, envelope.organization_id),
      recipient: { id: recipient.id, name: recipient.name, email: recipient.email, role: recipient.role, routing_order: recipient.routing_order },
      fields: ownFields ?? [],
      completed_fields: (displayFields ?? []).map((field) => ({ ...field, recipient: recipientNames.get(field.recipient_id) ?? null })),
      pdf_url: pdf.signedUrl,
      pdf_url_expires_in: SIGNED_URL_SECONDS,
    });
  } catch (error) {
    return errorResponse(error);
  }
});
