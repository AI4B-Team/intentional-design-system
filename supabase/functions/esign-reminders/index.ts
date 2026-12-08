import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { adminClient } from "../_shared/esign-auth.ts";
import { currentRoutingGroup, dispatchRoutingGroup, EsignEnvelope, EsignRecipient, logEvent, organizationName } from "../_shared/esign-core.ts";
import { errorResponse, esignCorsHeaders, jsonResponse } from "../_shared/esign-http.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: esignCorsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);
  const authFailure = authenticateCronRequest(req);
  if (authFailure) return authFailure;
  try {
    const admin = adminClient();
    const { data, error } = await admin.from("esign_envelopes").select("*").in("status", ["sent", "in_progress"]).limit(200);
    if (error) throw error;
    let reminded = 0;
    let expired = 0;
    const failures: Array<{ envelope_id: string; error: string }> = [];
    for (const envelope of (data ?? []) as EsignEnvelope[]) {
      try {
        if (envelope.expires_at && new Date(envelope.expires_at).getTime() <= Date.now()) {
          await admin.from("esign_envelopes").update({ status: "expired" }).eq("id", envelope.id);

          await logEvent(admin, { envelopeId: envelope.id, eventType: "expired", metadata: { expires_at: envelope.expires_at } });
          expired++;
          continue;
        }
        if (!envelope.reminder_frequency_days) continue;
        const lastReminder = envelope.last_reminder_at ?? envelope.sent_at;
        if (!lastReminder || Date.now() - new Date(lastReminder).getTime() < envelope.reminder_frequency_days * 86400000) continue;
        const missing = [
          ...(!Deno.env.get("RESEND_API_KEY")?.trim() ? ["RESEND_API_KEY"] : []),
          ...(!Deno.env.get("ESIGN_FROM_EMAIL")?.trim() ? ["ESIGN_FROM_EMAIL"] : []),
          ...(!(Deno.env.get("PUBLIC_APP_URL")?.trim() || Deno.env.get("APP_URL")?.trim()) ? ["PUBLIC_APP_URL"] : []),
        ];
        if (missing.length) {
          await logEvent(admin, { envelopeId: envelope.id, eventType: "email_failed", metadata: { notification: "scheduled_reminder", reason: "not_configured", missing } });
          failures.push({ envelope_id: envelope.id, error: `email_not_configured: ${missing.join(", ")}` });
          continue;
        }
        const { data: recipientData, error: recipientError } = await admin.from("esign_recipients").select("*").eq("envelope_id", envelope.id);
        if (recipientError) throw recipientError;
        const current = currentRoutingGroup((recipientData ?? []) as EsignRecipient[], envelope.signing_order);
        if (current.length === 0) continue;
        const dispatch = await dispatchRoutingGroup({ admin, req, envelope, recipients: current, orgName: await organizationName(admin, envelope.organization_id), kind: "remind" });
        if (dispatch.emailNotConfigured) { failures.push({ envelope_id: envelope.id, error: "email_delivery_unavailable" }); continue; }
        const { error: updateError } = await admin.from("esign_envelopes").update({ last_reminder_at: new Date().toISOString() }).eq("id", envelope.id);
        if (updateError) throw updateError;
        reminded++;
      } catch (error) {
        failures.push({ envelope_id: envelope.id, error: error instanceof Error ? error.message : "unknown" });
      }
    }
    return jsonResponse({ ok: true, reminded, expired, failures });
  } catch (error) {
    return errorResponse(error);
  }
});
