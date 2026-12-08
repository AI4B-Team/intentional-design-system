import type { AdminClient } from "./esign-auth.ts";
import { assertOrgDocumentPath, ESIGN_BUCKET, logEvent } from "./esign-core.ts";
import { EsignError } from "./esign-http.ts";

import { validatePageCount, validateRecipientCount } from "./esign-limits.ts";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fieldTypes = new Set(["signature", "initials", "date_signed", "text", "checkbox", "name", "email"]);
const roles = new Set(["signer", "cc", "approver"]);

export interface DraftRecipientInput {
  id: string;
  name: string;
  email: string;
  role: "signer" | "cc" | "approver";
  routing_order: number;
  is_sender?: boolean;
}

export interface DraftFieldInput {
  id?: string;
  recipient_id: string;
  type: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  required: boolean;
  label?: string;
}

export interface SaveDraftInput {
  envelope_id?: string;
  title: string;
  message?: string;
  signing_order: "sequential" | "parallel";
  self_sign_mode: "none" | "auto" | "manual";
  source_pdf_path: string;
  page_count: number;
  template_id?: string | null;
  property_id?: string | null;
  expires_at?: string | null;
  reminder_frequency_days?: number | null;
  recipients: DraftRecipientInput[];
  fields: DraftFieldInput[];
}

function text(value: unknown, max: number, required = false): string {
  const result = typeof value === "string" ? value.trim() : "";
  if ((required && !result) || result.length > max) throw new EsignError(400, "invalid_draft_content");
  return result;
}

export function validateDraft(value: SaveDraftInput): SaveDraftInput {
  if (!value || typeof value !== "object") throw new EsignError(400, "draft_required");
  text(value.title, 300, true);
  if (value.message && value.message.length > 5000) throw new EsignError(400, "message_too_long");
  validatePageCount(value.page_count);
  if (!["sequential", "parallel"].includes(value.signing_order) || !["none", "auto", "manual"].includes(value.self_sign_mode)) throw new EsignError(400, "invalid_signing_mode");
  if (!Array.isArray(value.recipients) || value.recipients.length > 20 || !Array.isArray(value.fields) || value.fields.length > 1000) throw new EsignError(400, "too_many_draft_items");
  validateRecipientCount(value.recipients.length);
  if (value.reminder_frequency_days != null && (!Number.isInteger(value.reminder_frequency_days) || value.reminder_frequency_days < 1 || value.reminder_frequency_days > 365)) throw new EsignError(400, "invalid_reminder_frequency");
  const recipientIds = new Set<string>();
  for (const recipient of value.recipients) {
    if (!uuid.test(recipient.id) || recipientIds.has(recipient.id)) throw new EsignError(400, "invalid_recipient_id");
    recipientIds.add(recipient.id);
    text(recipient.name, 200, true);
    if ((recipient.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.email)) || recipient.email.length > 320) throw new EsignError(400, "invalid_recipient_email");
    if (!roles.has(recipient.role) || !Number.isInteger(recipient.routing_order) || recipient.routing_order < 1 || recipient.routing_order > 1000) throw new EsignError(400, "invalid_recipient_routing");
  }
  if (value.recipients.filter((recipient) => recipient.is_sender).length > 1) throw new EsignError(400, "multiple_sender_recipients");
  for (const field of value.fields) {
    if (!recipientIds.has(field.recipient_id) || !fieldTypes.has(field.type)) throw new EsignError(400, "invalid_field_recipient");
    if (!Number.isInteger(field.page) || field.page < 1 || field.page > value.page_count) throw new EsignError(400, "invalid_field_page");
    if (![field.x, field.y, field.width, field.height].every(Number.isFinite) || field.x < 0 || field.y < 0 || field.width <= 0 || field.height <= 0 || field.x + field.width > 1 || field.y + field.height > 1) throw new EsignError(400, "invalid_field_coordinates");
  }
  return value;
}

export async function saveDraft(admin: AdminClient, userId: string, organizationId: string, input: SaveDraftInput) {
  const value = validateDraft(input);
  assertOrgDocumentPath(value.source_pdf_path, organizationId);
  let envelopeId = value.envelope_id;
  const envelopeValues = {
    organization_id: organizationId,
    title: value.title.trim(),
    message: value.message?.trim() || null,
    signing_order: value.signing_order,
    self_sign_mode: value.self_sign_mode,
    source_pdf_path: value.source_pdf_path,
    page_count: value.page_count,
    template_id: value.template_id || null,
    property_id: value.property_id || null,
    expires_at: value.expires_at || null,
    reminder_frequency_days: value.reminder_frequency_days || null,
  };
  if (envelopeId) {
    if (!uuid.test(envelopeId)) throw new EsignError(400, "invalid_envelope_id");
    const { data, error } = await admin.from("esign_envelopes").update(envelopeValues).eq("id", envelopeId).eq("organization_id", organizationId).eq("status", "draft").select("id").maybeSingle();
    if (error) throw new EsignError(500, "draft_update_failed", error.message);
    if (!data) {
      const { data: existing } = await admin.from("esign_envelopes").select("id").eq("id", envelopeId).maybeSingle();
      if (existing) throw new EsignError(404, "draft_not_found");
      const { data: created, error: createError } = await admin.from("esign_envelopes").insert({ ...envelopeValues, id: envelopeId, created_by: userId }).select("id").single();
      if (createError || !created) throw new EsignError(500, "draft_create_failed", createError?.message);
    }
  } else {
    const { data, error } = await admin.from("esign_envelopes").insert({ ...envelopeValues, created_by: userId }).select("id").single();
    if (error || !data) throw new EsignError(500, "draft_create_failed", error?.message);
    envelopeId = data.id;
  }
  if (!envelopeId) throw new EsignError(500, "draft_create_failed");
  const { error: deleteError } = await admin.from("esign_recipients").delete().eq("envelope_id", envelopeId);
  if (deleteError) throw new EsignError(500, "draft_recipient_reset_failed", deleteError.message);
  if (value.recipients.length > 0) {
    const { error } = await admin.from("esign_recipients").insert(value.recipients.map((recipient) => ({
      id: recipient.id,
      envelope_id: envelopeId,
      organization_id: organizationId,
      name: recipient.name.trim(),
      email: recipient.email.trim().toLowerCase(),
      role: recipient.role,
      routing_order: recipient.routing_order,
      is_sender: recipient.is_sender === true,
    })));
    if (error) throw new EsignError(500, "draft_recipients_save_failed", error.message);
  }
  if (value.fields.length > 0) {
    const { error } = await admin.from("esign_fields").insert(value.fields.map((field) => ({
      ...(field.id && uuid.test(field.id) ? { id: field.id } : {}),
      envelope_id: envelopeId,
      recipient_id: field.recipient_id,
      type: field.type,
      page: field.page,
      x: field.x,
      y: field.y,
      width: field.width,
      height: field.height,
      required: field.required,
      label: field.label?.slice(0, 200) || null,
    })));
    if (error) throw new EsignError(500, "draft_fields_save_failed", error.message);
  }
  await logEvent(admin, { envelopeId, eventType: "created", metadata: { draft_saved: true, recipient_count: value.recipients.length, field_count: value.fields.length } });
  return envelopeId;
}

export async function saveTemplateFromEnvelope(admin: AdminClient, userId: string, organizationId: string, envelopeId: string, name: string, description: string, category: string) {
  text(name, 200, true);
  if (description.length > 2000 || category.length > 80) throw new EsignError(400, "invalid_template_details");
  const { data: envelope, error } = await admin.from("esign_envelopes").select("*").eq("id", envelopeId).eq("organization_id", organizationId).maybeSingle();
  if (error || !envelope) throw new EsignError(404, "envelope_not_found");
  const [{ data: recipients, error: recipientError }, { data: fields, error: fieldError }] = await Promise.all([
    admin.from("esign_recipients").select("*").eq("envelope_id", envelopeId).order("routing_order"),
    admin.from("esign_fields").select("*").eq("envelope_id", envelopeId),
  ]);
  if (recipientError || fieldError) throw new EsignError(500, "template_source_load_failed");
  const templateId = crypto.randomUUID();
  const templatePath = `${organizationId}/templates/${templateId}/original.pdf`;
  const { error: copyError } = await admin.storage.from(ESIGN_BUCKET).copy(envelope.source_pdf_path, templatePath);
  if (copyError) throw new EsignError(500, "template_pdf_copy_failed", copyError.message);
  const roleKeys = new Map<string, string>();
  const templateRoles: Array<{ key: string; label: string; role: string; routing_order: number; is_sender: boolean }> = [];
  for (const recipient of recipients ?? []) {
    const key = recipient.is_sender ? "sender" : `recipient_${templateRoles.length + 1}`;
    roleKeys.set(recipient.id, key);
    templateRoles.push({ key, label: recipient.name, role: recipient.role, routing_order: recipient.routing_order, is_sender: recipient.is_sender });
  }
  const templateFields = (fields ?? []).map((field) => ({
    role_key: roleKeys.get(field.recipient_id), type: field.type, page: field.page,
    x: field.x, y: field.y, width: field.width, height: field.height, required: field.required, label: field.label,
  }));
  const { error: insertError } = await admin.from("esign_templates").insert({
    id: templateId, organization_id: organizationId, created_by: userId, name: name.trim(), description: description.trim() || null,
    category: category.trim() || "other", source_pdf_path: templatePath, page_count: envelope.page_count, fields: templateFields, roles: templateRoles,
  });
  if (insertError) throw new EsignError(500, "template_save_failed", insertError.message);
  return templateId;
}
