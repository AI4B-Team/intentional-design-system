import { appOrigin, clientIp, EsignError, userAgent } from "./esign-http.ts";
import { EmailResult, sendEsignEmail, signingEmail } from "./esign-email.ts";
import type { AdminClient } from "./esign-auth.ts";

export const ESIGN_BUCKET = "esign-documents";
export const SIGNED_URL_SECONDS = 600;

export type EnvelopeStatus = "draft" | "sent" | "in_progress" | "completed" | "declined" | "voided" | "expired";
export type RecipientStatus = "pending" | "sent" | "viewed" | "signed" | "declined";
export type FieldType = "signature" | "initials" | "date_signed" | "text" | "checkbox" | "name" | "email";

export interface EsignEnvelope {
  id: string;
  organization_id: string;
  created_by: string;
  title: string;
  message: string | null;
  status: EnvelopeStatus;
  signing_order: "sequential" | "parallel";
  source_pdf_path: string;
  page_count: number;
  completed_pdf_path: string | null;
  certificate_pdf_path: string | null;
  expires_at: string | null;
  reminder_frequency_days: number | null;
  self_sign_mode: "none" | "auto" | "manual";
  last_reminder_at: string | null;
  sent_at: string | null;
}

export interface EsignRecipient {
  id: string;
  envelope_id: string;
  organization_id: string;
  name: string;
  email: string;
  role: "signer" | "cc" | "approver";
  routing_order: number;
  status: RecipientStatus;
  access_token_hash: string | null;
  token_expires_at: string | null;
  sent_at: string | null;
  viewed_at: string | null;
  signed_at: string | null;
  signer_ip: string | null;
  signer_user_agent: string | null;
  is_sender: boolean;
  view_count: number;
  last_viewed_at: string | null;
}

export interface EsignField {
  id: string;
  envelope_id: string;
  recipient_id: string;
  type: FieldType;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  required: boolean;
  label: string | null;
  value: string | null;
  filled_at: string | null;
}

export interface EventInput {
  envelopeId: string;
  recipientId?: string | null;
  eventType: string;
  actorEmail?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

export async function sha256Hex(value: string | ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = typeof value === "string"
    ? new TextEncoder().encode(value)
    : value instanceof Uint8Array
    ? value
    : new Uint8Array(value);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy.buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function generateAccessToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function assertOrgDocumentPath(path: string, organizationId: string): void {
  if (!path.startsWith(`${organizationId}/`) || path.includes("..")) {
    throw new EsignError(400, "invalid_document_path");
  }
}

export async function logEvent(admin: AdminClient, input: EventInput): Promise<void> {
  const { error } = await admin.from("esign_events").insert({
    envelope_id: input.envelopeId,
    recipient_id: input.recipientId ?? null,
    event_type: input.eventType,
    actor_email: input.actorEmail ?? null,
    ip: input.ip ?? null,
    user_agent: input.userAgent ?? null,
    metadata: input.metadata ?? {},
  });
  if (error) throw new EsignError(500, "audit_event_failed", error.message);
}

export async function rotateRecipientToken(
  admin: AdminClient,
  recipient: EsignRecipient,
  envelope: EsignEnvelope,
): Promise<{ token: string; expiresAt: string }> {
  const token = generateAccessToken();
  const accessTokenHash = await sha256Hex(token);
  const expiresAt = envelope.expires_at ?? new Date(Date.now() + 30 * 86400000).toISOString();
  const { data: rotated, error } = await admin.from("esign_recipients").update({
    access_token_hash: accessTokenHash,
    token_expires_at: expiresAt,
  }).eq("id", recipient.id).in("status", ["pending", "sent", "viewed"]).select("id").maybeSingle();
  if (error) throw new EsignError(500, "token_rotation_failed", error.message);
  if (!rotated) throw new EsignError(409, "signing_session_closed");
  return { token, expiresAt };
}

export function currentRoutingGroup(recipients: EsignRecipient[], signingOrder: "sequential" | "parallel") {
  const pending = recipients.filter((recipient) => recipient.role !== "cc" && recipient.status !== "signed" && recipient.status !== "declined");
  if (pending.length === 0) return [];
  if (signingOrder === "parallel") return pending;
  const order = Math.min(...pending.map((recipient) => recipient.routing_order));
  return pending.filter((recipient) => recipient.routing_order === order);
}

export function assertRecipientsTurn(envelope: EsignEnvelope, recipient: EsignRecipient, recipients: EsignRecipient[]): void {
  if (recipient.role === "cc") throw new EsignError(403, "recipient_is_cc");
  const current = currentRoutingGroup(recipients, envelope.signing_order);
  if (!current.some((item) => item.id === recipient.id)) throw new EsignError(403, "not_recipients_turn");
}

export async function loadTokenContext(admin: AdminClient, token: unknown) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new EsignError(401, "invalid_signing_token");
  }
  const tokenHash = await sha256Hex(token);
  const { data, error } = await admin.from("esign_recipients")
    .select("*, envelope:esign_envelopes!inner(*)")
    .eq("access_token_hash", tokenHash)
    .maybeSingle();
  if (error || !data) throw new EsignError(401, "invalid_signing_token");
  const recipient = data as unknown as EsignRecipient & { envelope: EsignEnvelope };
  const envelope = recipient.envelope;
  if (["completed", "voided", "declined", "expired", "draft"].includes(envelope.status)) {
    throw new EsignError(409, `envelope_${envelope.status}`);
  }
  if (["signed", "declined"].includes(recipient.status)) throw new EsignError(409, `recipient_${recipient.status}`);
  if (recipient.token_expires_at && new Date(recipient.token_expires_at).getTime() <= Date.now()) {
    throw new EsignError(410, "signing_token_expired");
  }
  if (envelope.expires_at && new Date(envelope.expires_at).getTime() <= Date.now()) {
    throw new EsignError(410, "envelope_expired");
  }
  return { recipient, envelope };
}

export async function organizationName(admin: AdminClient, organizationId: string): Promise<string> {
  const { data } = await admin.from("organizations").select("name").eq("id", organizationId).single();
  return (data?.name as string | undefined) ?? "Real Elite";
}

export interface DispatchResult {
  links: Array<{ recipient_id: string; email: string; signing_url: string }>;
  emailNotConfigured: boolean;
  emailResults: Array<{ recipient_id: string; result: EmailResult }>;
}

export function recipientDispatchState(recipient: EsignRecipient, now: string) {
  return { status: recipient.viewed_at ? "viewed" : "sent", sent_at: recipient.sent_at ?? now };
}

export async function dispatchRoutingGroup(input: {
  admin: AdminClient;
  req: Request;
  envelope: EsignEnvelope;
  recipients: EsignRecipient[];
  orgName: string;
  kind: "send" | "resend" | "remind";
}): Promise<DispatchResult> {
  const { admin, req, envelope, recipients, orgName, kind } = input;
  const result: DispatchResult = { links: [], emailNotConfigured: false, emailResults: [] };
  for (const recipient of recipients) {
    const { token } = await rotateRecipientToken(admin, recipient, envelope);
    const signingUrl = `${appOrigin(req)}/sign/${token}`;
    const now = new Date().toISOString();
    const { error } = await admin.from("esign_recipients").update(recipientDispatchState(recipient, now)).eq("id", recipient.id).in("status", ["pending", "sent", "viewed"]);
    if (error) throw new EsignError(500, "recipient_update_failed", error.message);
    const emailInput = signingEmail({
      recipientName: recipient.name,
      organizationName: orgName,
      title: envelope.title,
      message: envelope.message,
      signingUrl,
      reminder: kind === "remind",
    });
    const emailResult = await sendEsignEmail({ ...emailInput, to: recipient.email });
    result.links.push({ recipient_id: recipient.id, email: recipient.email, signing_url: signingUrl });
    result.emailResults.push({ recipient_id: recipient.id, result: emailResult });
    if (emailResult.status !== "sent") result.emailNotConfigured = true;
    await logEvent(admin, {
      envelopeId: envelope.id,
      recipientId: recipient.id,
      eventType: kind === "remind" ? "reminder_sent" : kind === "resend" ? "resent" : "sent",
      actorEmail: recipient.email,
      metadata: { routing_order: recipient.routing_order },
    });
    await logEvent(admin, {
      envelopeId: envelope.id,
      recipientId: recipient.id,
      eventType: emailResult.status === "sent" ? "email_sent" : "email_failed",
      actorEmail: recipient.email,
      metadata: emailResult.status === "sent"
        ? { provider_id: emailResult.id }
        : { reason: emailResult.status, detail: emailResult.status === "failed" ? emailResult.error : emailResult.missing.join(", ") },
    });
  }
  return result;
}

export async function notifySenderAndRecipients(input: {
  admin: AdminClient;
  envelope: EsignEnvelope;
  recipients: EsignRecipient[];
  senderEmail: string | null;
  heading: string;
  detail: string;
  downloadUrl?: string;
}): Promise<boolean> {
  const { noticeEmail } = await import("./esign-email.ts");
  const addresses = [...new Set([input.senderEmail, ...input.recipients.map((recipient) => recipient.email)].filter(Boolean))] as string[];
  let notConfigured = false;
  for (const email of addresses) {
    const content = noticeEmail({ title: input.envelope.title, heading: input.heading, detail: input.detail, downloadUrl: input.downloadUrl });
    const result = await sendEsignEmail({ ...content, to: email });
    if (result.status !== "sent") notConfigured = true;
    if (result.status === "sent" && input.heading === "Signing completed") {
      const cc = input.recipients.filter(recipient => recipient.role === "cc" && recipient.email === email);
      for (const recipient of cc) await input.admin.from("esign_recipients").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", recipient.id);
    }
    await logEvent(input.admin, {
      envelopeId: input.envelope.id,
      eventType: result.status === "sent" ? "email_sent" : "email_failed",
      actorEmail: email,
      metadata: { notification: input.heading, reason: result.status },
    });
  }
  return notConfigured;
}

export function requestAudit(req: Request) {
  return { ip: clientIp(req), userAgent: userAgent(req) };
}
