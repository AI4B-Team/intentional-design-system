import { adminClient, requireInternalService, senderEmail } from "../_shared/esign-auth.ts";
import {
  EsignEnvelope,
  EsignField,
  EsignRecipient,
  ESIGN_BUCKET,
  logEvent,
  notifySenderAndRecipients,
} from "../_shared/esign-core.ts";
import { errorResponse, esignCorsHeaders, EsignError, jsonResponse } from "../_shared/esign-http.ts";
import { buildCompletedDocuments } from "../_shared/esign-pdf.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: esignCorsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);
  try {
    await requireInternalService(req);
    const body = await req.json() as { envelope_id?: string };
    if (!body.envelope_id) throw new EsignError(400, "envelope_id_required");
    const admin = adminClient();
    const { data: envelopeData, error: envelopeError } = await admin.from("esign_envelopes").select("*").eq("id", body.envelope_id).maybeSingle();
    if (envelopeError || !envelopeData) throw new EsignError(404, "envelope_not_found");
    const envelope = envelopeData as EsignEnvelope;
    if (envelope.status === "completed" && envelope.completed_pdf_path) {
      const { data } = await admin.storage.from(ESIGN_BUCKET).createSignedUrl(envelope.completed_pdf_path, 600);
      return jsonResponse({ ok: true, status: "completed", download_url: data?.signedUrl, email_not_configured: false });
    }
    if (["voided", "declined", "expired", "draft"].includes(envelope.status)) throw new EsignError(409, "envelope_not_completable");
    const [{ data: recipientData, error: recipientsError }, { data: fieldData, error: fieldsError }, { data: eventData, error: eventsError }] = await Promise.all([
      admin.from("esign_recipients").select("*").eq("envelope_id", envelope.id).order("routing_order"),
      admin.from("esign_fields").select("*").eq("envelope_id", envelope.id).not("filled_at", "is", null),
      admin.from("esign_events").select("*").eq("envelope_id", envelope.id).order("created_at"),
    ]);
    if (recipientsError || fieldsError || eventsError) throw new EsignError(500, "completion_data_load_failed");
    const recipients = (recipientData ?? []) as EsignRecipient[];
    if (!recipients.some(recipient => recipient.role !== "cc")) throw new EsignError(409, "signatures_incomplete");
    if (recipients.some((recipient) => recipient.role !== "cc" && recipient.status !== "signed")) {
      throw new EsignError(409, "signatures_incomplete");
    }
    const documents = await buildCompletedDocuments({
      admin,
      envelope,
      recipients,
      fields: (fieldData ?? []) as EsignField[],
      events: eventData ?? [],
    });
    const basePath = `${envelope.organization_id}/${envelope.id}`;
    const completedPath = `${basePath}/completed.pdf`;
    const certificatePath = `${basePath}/certificate.pdf`;
    const [{ error: completedUploadError }, { error: certificateUploadError }] = await Promise.all([
      admin.storage.from(ESIGN_BUCKET).upload(completedPath, documents.completedBytes, { contentType: "application/pdf", upsert: true }),
      admin.storage.from(ESIGN_BUCKET).upload(certificatePath, documents.certificateBytes, { contentType: "application/pdf", upsert: true }),
    ]);
    if (completedUploadError || certificateUploadError) throw new EsignError(500, "completed_upload_failed");
    const completedAt = new Date().toISOString();
    const { data: completed, error: updateError } = await admin.from("esign_envelopes").update({
      status: "completed",
      completed_pdf_path: completedPath,
      certificate_pdf_path: certificatePath,
      completed_at: completedAt,
    }).eq("id", envelope.id).in("status", ["sent", "in_progress"]).select("id").maybeSingle();
    if (!completed && !updateError) throw new EsignError(409, "envelope_not_completable");
    if (updateError) throw new EsignError(500, "envelope_update_failed", updateError.message);

    await logEvent(admin, {
      envelopeId: envelope.id,
      eventType: "completed",
      metadata: {
        original_sha256: documents.originalSha256,
        signed_sha256_before_certificate: documents.signedSha256,
        completed_sha256: documents.completedSha256,
      },
    });
    const { data: download, error: downloadError } = await admin.storage.from(ESIGN_BUCKET).createSignedUrl(completedPath, 7 * 86400);
    if (downloadError || !download) throw new EsignError(500, "download_url_failed");
    const emailNotConfigured = await notifySenderAndRecipients({
      admin,
      envelope: { ...envelope, status: "completed", completed_pdf_path: completedPath },
      recipients,
      senderEmail: await senderEmail(admin, envelope.created_by),
      heading: "Signing completed",
      detail: `All required parties signed “${envelope.title}”. The signed copy link expires in seven days.`,
      downloadUrl: download.signedUrl,
    });
    return jsonResponse({ ok: true, status: "completed", completed_pdf_path: completedPath, certificate_pdf_path: certificatePath, download_url: download.signedUrl, email_not_configured: emailNotConfigured });
  } catch (error) {
    return errorResponse(error);
  }
});
