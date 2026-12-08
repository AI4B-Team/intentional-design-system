// Sends an outbound email (Resend) or SMS (Twilio via connector gateway) for a
// signed-in workspace member, then records it in inbox_messages + activity_log.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3.23.8";
import { reportError } from "../_shared/report-error.ts";
import { recordNotConfiguredAttempt } from "../_shared/comms-attempt.ts";

const RATE_LIMIT_PER_MINUTE = 30;
const GATEWAY = "https://connector-gateway.lovable.dev/twilio";

const Body = z.object({
  organization_id: z.string().uuid(),
  channel: z.enum(["email", "sms"]),
  to: z.string().trim().min(3).max(320),
  subject: z.string().trim().max(300).optional(),
  body: z.string().trim().min(1).max(10000),
  contact_name: z.string().trim().max(200).optional(),
  entity_type: z.string().trim().max(50).optional(),
  entity_id: z.string().uuid().optional(),
  property_id: z.string().uuid().optional(),
});

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

function normalizePhone(raw: string): string | null {
  const d = raw.replace(/\D/g, "");
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d.startsWith("1")) return `+${d}`;
  if (raw.trim().startsWith("+") && d.length >= 8 && d.length <= 15) return `+${d}`;
  return null;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  try {
    const auth = req.headers.get("Authorization");
    if (!auth?.startsWith("Bearer ")) return json(401, { error: "unauthorized" });
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) throw new Error("Service configuration is unavailable");
    const userClient = createClient(url, anonKey, { global: { headers: { Authorization: auth } } });
    const { data: claims, error: claimsErr } = await userClient.auth.getClaims(auth.slice(7));
    if (claimsErr || !claims?.claims?.sub) return json(401, { error: "unauthorized" });
    const userId = claims.claims.sub as string;

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json(400, { error: "invalid_request", details: parsed.error.flatten().fieldErrors });
    const input = parsed.data;

    const admin = createClient(url, serviceKey);
    const { data: member } = await admin.from("organization_members").select("organization_id")
      .eq("user_id", userId).eq("organization_id", input.organization_id).eq("status", "active").maybeSingle();
    if (!member) return json(403, { error: "not_a_member" });

    // Recipient validation
    let recipient = input.to;
    if (input.channel === "email") {
      if (!z.string().email().safeParse(recipient).success) return json(400, { error: "invalid_recipient", message: "That email address isn't valid." });
      if (!input.subject) return json(400, { error: "invalid_request", message: "Subject is required." });
    } else {
      const p = normalizePhone(recipient);
      if (!p) return json(400, { error: "invalid_recipient", message: "That phone number isn't valid." });
      recipient = p;
      if (input.body.length > 1600) return json(400, { error: "invalid_request", message: "Text messages are limited to 1600 characters." });
    }

    // Per-user rate limit: outbound messages in the last minute
    const since = new Date(Date.now() - 60_000).toISOString();
    const { count } = await admin.from("inbox_messages").select("id", { count: "exact", head: true })
      .eq("user_id", userId).eq("direction", "outbound").gte("created_at", since);
    if ((count ?? 0) >= RATE_LIMIT_PER_MINUTE) {
      return json(429, { error: "rate_limited", message: `You can send up to ${RATE_LIMIT_PER_MINUTE} messages per minute. Try again shortly.` });
    }

    const logNotConfigured = (missing: (string | false)[]) => recordNotConfiguredAttempt(
      (row) => admin.from("activity_log").insert(row),
      { organizationId: input.organization_id, userId, channel: input.channel, recipient,
        contactName: input.contact_name, entityType: input.entity_type, entityId: input.entity_id,
        subject: input.subject, missing: missing.filter((value): value is string => typeof value === "string") },
    );

    // Provider configuration
    let providerId: string | null = null;
    let providerError: string | null = null;
    let fromValue = "";

    if (input.channel === "email") {
      const key = Deno.env.get("RESEND_API_KEY")?.trim();
      const from = (Deno.env.get("COMMS_FROM_EMAIL") || Deno.env.get("ESIGN_FROM_EMAIL"))?.trim();
      if (!key || !from) {
        await logNotConfigured([!key && "RESEND_API_KEY", !from && "COMMS_FROM_EMAIL or ESIGN_FROM_EMAIL"]);
        return json(200, { error: "not_configured", channel: "email", missing: [!key && "RESEND_API_KEY", !from && "COMMS_FROM_EMAIL or ESIGN_FROM_EMAIL"].filter(Boolean) });
      }
      fromValue = from;
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from, to: [recipient], subject: input.subject,
          text: input.body,
          html: `<div style="font-family:sans-serif;white-space:pre-wrap">${escapeHtml(input.body)}</div>`,
        }),
      });
      const text = await res.text();
      if (res.ok) providerId = (JSON.parse(text || "{}") as { id?: string }).id ?? null;
      else providerError = `Email provider error [${res.status}]: ${text.slice(0, 500)}`;
    } else {
      const lovableKey = Deno.env.get("LOVABLE_API_KEY");
      const twilioKey = Deno.env.get("TWILIO_API_KEY");
      const { data: org } = await admin.from("organizations").select("twilio_phone_number").eq("id", input.organization_id).maybeSingle();
      const from = (org?.twilio_phone_number as string | null) || Deno.env.get("TWILIO_PHONE_NUMBER") || "";
      if (!lovableKey || !twilioKey || !from) {
        await logNotConfigured([!twilioKey && "Twilio connection", !from && "Twilio phone number"]);
        return json(200, { error: "not_configured", channel: "sms", missing: [!twilioKey && "Twilio connection", !from && "Twilio phone number"].filter(Boolean) });
      }
      fromValue = from;
      const res = await fetch(`${GATEWAY}/Messages.json`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": twilioKey,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ To: recipient, From: from, Body: input.body }),
      });
      const text = await res.text();
      if (res.ok) providerId = (JSON.parse(text || "{}") as { sid?: string }).sid ?? null;
      else providerError = `SMS provider error [${res.status}]: ${text.slice(0, 500)}`;
    }

    const status = providerError ? "failed" : "sent";
    const { data: msg } = await admin.from("inbox_messages").insert({
      user_id: userId,
      organization_id: input.organization_id,
      direction: "outbound",
      channel: input.channel,
      subject: input.subject ?? null,
      body: input.body,
      contact_name: input.contact_name ?? null,
      contact_email: input.channel === "email" ? recipient : null,
      contact_phone: input.channel === "sms" ? recipient : null,
      property_id: input.property_id ?? null,
      external_id: providerId,
      is_read: true,
      metadata: { status, provider: input.channel === "email" ? "resend" : "twilio", provider_message_id: providerId, from: fromValue, error: providerError, entity_type: input.entity_type ?? null, entity_id: input.entity_id ?? null },
    }).select("id").single();

    await admin.from("activity_log").insert({
      organization_id: input.organization_id,
      user_id: userId,
      action: input.channel === "email" ? (providerError ? "email_failed" : "email_sent") : (providerError ? "sms_failed" : "sms_sent"),
      entity_type: input.entity_type ?? "contact",
      entity_id: input.entity_id ?? null,
      entity_name: input.contact_name ?? recipient,
      metadata: { to: recipient, subject: input.subject ?? null, inbox_message_id: msg?.id ?? null, provider_message_id: providerId, status, error: providerError },
    });

    if (providerError) {
      console.error(providerError);
      return json(502, { error: "provider_error", message: providerError, status });
    }
    return json(200, { ok: true, status, provider_message_id: providerId, inbox_message_id: msg?.id ?? null });
  } catch (err) {
    await reportError(err, { functionName: "comms-send" });
    return json(500, { error: "internal_error", message: err instanceof Error ? err.message : String(err) });
  }
});
