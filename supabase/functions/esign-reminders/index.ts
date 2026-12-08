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
          await admin.from("esign_recipients").update({ access_token_hash: null, token_expires_at: null }).eq("envelope_id", envelope.id);
          await logEvent(admin, { envelopeId: envelope.id, eventType: "expired", metadata: { expires_at: envelope.expires_at } });
          expired++;
          continue;
        }
        if (!envelope.reminder_frequency_days) continue;
        const lastReminder = envelope.last_reminder_at ?? envelope.sent_at;
        if (!lastReminder || Date.now() - new Date(lastReminder).getTime() < envelope.reminder_frequency_days * 86400000) continue;
        const { data: recipientData } = await admin.from("esign_recipients").select("*").eq("envelope_id", envelope.id);
        const current = currentRoutingGroup((recipientData ?? []) as EsignRecipient[], envelope.signing_order);
        if (current.length === 0) continue;
        await dispatchRoutingGroup({ admin, req, envelope, recipients: current, orgName: await organizationName(admin, envelope.organization_id), kind: "remind" });
        await admin.from("esign_envelopes").update({ last_reminder_at: new Date().toISOString() }).eq("id", envelope.id);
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
