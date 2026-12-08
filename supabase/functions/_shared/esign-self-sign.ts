import type { AdminClient } from "./esign-auth.ts";
import { ESIGN_BUCKET, EsignEnvelope, EsignField, EsignRecipient, logEvent, requestAudit } from "./esign-core.ts";
import { EsignError } from "./esign-http.ts";

interface SavedSignature {
  signature_image_path: string;
  initials_image_path: string | null;
  typed_name: string | null;
}

async function downloadImage(admin: AdminClient, bucket: string, path: string): Promise<Uint8Array> {
  const { data, error } = await admin.storage.from(bucket).download(path);
  if (error || !data) throw new EsignError(400, "saved_signature_unavailable", "Your saved signature image could not be loaded. Please save it again.");
  return new Uint8Array(await data.arrayBuffer());
}

async function loadSavedSignature(admin: AdminClient, envelope: EsignEnvelope, userId: string) {
  const { data, error } = await admin.from("esign_user_signatures").select("signature_image_path, initials_image_path, typed_name").eq("user_id", userId).eq("organization_id", envelope.organization_id).maybeSingle();
  if (error) throw new EsignError(500, "saved_signature_load_failed");
  const saved = data as SavedSignature | null;
  if (saved?.signature_image_path) {
    return {
      signature: await downloadImage(admin, ESIGN_BUCKET, saved.signature_image_path),
      initials: saved.initials_image_path ? await downloadImage(admin, ESIGN_BUCKET, saved.initials_image_path) : null,
      typedName: saved.typed_name,
    };
  }

  const { data: organization } = await admin.from("organizations").select("signature_url").eq("id", envelope.organization_id).maybeSingle();
  const signatureUrl = organization?.signature_url as string | null | undefined;
  const path = signatureUrl?.match(/\/signatures\/(.+?)(?:\?.*)?$/)?.[1] ?? signatureUrl;
  if (path && !/^https?:\/\//i.test(path) && !path.includes("..")) {
    return { signature: await downloadImage(admin, "signatures", decodeURIComponent(path)), initials: null, typedName: null };
  }
  throw new EsignError(400, "saved_signature_required", "Save your signature in My Signature before using auto-sign.");
}

export async function applySenderAutoSignature(input: {
  admin: AdminClient;
  req: Request;
  envelope: EsignEnvelope;
  recipient: EsignRecipient;
  fields: EsignField[];
  userId: string;
  fallbackName: string;
}): Promise<EsignField[]> {
  const { admin, req, envelope, recipient, fields, userId } = input;
  const saved = await loadSavedSignature(admin, envelope, userId);
  const now = new Date().toISOString();
  const audit = requestAudit(req);
  let signatureImagePath: string | null = null;

  for (const field of fields) {
    let value: string | null = null;
    if (field.type === "signature" || field.type === "initials") {
      const image = field.type === "signature" ? saved.signature : saved.initials ?? saved.signature;
      const path = `${envelope.organization_id}/${envelope.id}/${recipient.id}/${field.id}.png`;
      const { error } = await admin.storage.from(ESIGN_BUCKET).upload(path, image, { contentType: "image/png", upsert: true });
      if (error) throw new EsignError(500, "auto_signature_upload_failed", error.message);
      value = path;
      if (field.type === "signature") signatureImagePath = path;
    } else if (field.type === "date_signed") value = now.slice(0, 10);
    else if (field.type === "name") value = saved.typedName || input.fallbackName;
    else if (field.type === "email") value = recipient.email;
    else if (field.required) throw new EsignError(400, "auto_sign_field_unsupported", `Auto-sign cannot complete required ${field.type} fields. Fill them manually or make them optional.`);

    if (value !== null) {
      const { error } = await admin.from("esign_fields").update({ value, filled_at: now }).eq("id", field.id).eq("recipient_id", recipient.id);
      if (error) throw new EsignError(500, "auto_sign_field_update_failed", error.message);
    }
  }

  const { error } = await admin.from("esign_recipients").update({
    status: "signed",
    signed_at: now,
    consent_at: now,
    signer_ip: audit.ip,
    signer_user_agent: audit.userAgent,
    signature_image_path: signatureImagePath,
    access_token_hash: null,
    token_expires_at: null,
  }).eq("id", recipient.id);
  if (error) throw new EsignError(500, "auto_sign_recipient_update_failed", error.message);

  await logEvent(admin, { envelopeId: envelope.id, recipientId: recipient.id, eventType: "consent_given", actorEmail: recipient.email, ...audit, metadata: { consent: "ESIGN/UETA", auto_signed: true } });
  await logEvent(admin, { envelopeId: envelope.id, recipientId: recipient.id, eventType: "field_filled", actorEmail: recipient.email, ...audit, metadata: { auto_signed: true } });
  await logEvent(admin, { envelopeId: envelope.id, recipientId: recipient.id, eventType: "signed", actorEmail: recipient.email, ...audit, metadata: { auto_signed: true } });
  return fields.map((field) => ({ ...field }));
}

export async function completeEnvelope(admin: AdminClient, envelopeId: string) {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) throw new EsignError(500, "server_not_configured");
  const response = await fetch(`${url}/functions/v1/esign-complete`, {
    method: "POST",
    headers: { Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ envelope_id: envelopeId }),
  });
  const result = await response.json() as { error?: string; email_not_configured?: boolean };
  if (!response.ok) throw new EsignError(500, "completion_failed", result.error);
  return result;
}
