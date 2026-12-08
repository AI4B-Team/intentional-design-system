import type { AdminClient } from "./esign-auth.ts";
import { senderEmail } from "./esign-auth.ts";
import { currentRoutingGroup, dispatchRoutingGroup, EsignEnvelope, EsignRecipient, logEvent, notifySenderAndRecipients, organizationName } from "./esign-core.ts";

export function reminderDue(envelope: Pick<EsignEnvelope, "status" | "expires_at" | "reminder_frequency_days" | "last_reminder_at" | "sent_at">, now = Date.now()) {
  if (!["sent", "in_progress"].includes(envelope.status)) return false;
  if (envelope.expires_at && new Date(envelope.expires_at).getTime() <= now) return false;
  const last = envelope.last_reminder_at ?? envelope.sent_at;
  return !!last && !!envelope.reminder_frequency_days && now - new Date(last).getTime() >= envelope.reminder_frequency_days * 86400000;
}

export async function processOrgDue(admin: AdminClient, req: Request, organizationId: string) {
  const { data: claimed, error: claimError } = await admin.rpc("claim_esign_processing", { p_org: organizationId });
  if (claimError) throw claimError;
  if (!claimed) return { throttled: true, reminded: 0, expired: 0, email_not_configured: false };
  let reminded = 0, expired = 0, emailNotConfigured = false;
  const failures: Array<{ envelope_id: string; error: string }> = [];
  // Keyset pagination: no permanently starved rows after the first 200.
  let after: string | null = null;
  for (;;) {
    let query = admin.from("esign_envelopes").select("*").eq("organization_id", organizationId)
      .in("status", ["sent", "in_progress", "expired"]).order("id").limit(100);
    if (after) query = query.gt("id", after);
    const { data, error } = await query;
    if (error) throw error;
    const envelopes = (data ?? []) as Array<EsignEnvelope & { expiry_notified_at: string | null }>;
    for (let envelope of envelopes) {
      try {
        if (["sent", "in_progress"].includes(envelope.status) && envelope.expires_at && new Date(envelope.expires_at).getTime() <= Date.now()) {
          const { data: updated, error: updateError } = await admin.from("esign_envelopes").update({ status: "expired" }).eq("id", envelope.id).in("status", ["sent", "in_progress"]).select("id").maybeSingle();
          if (updateError) throw updateError;
          if (!updated) continue;
          await logEvent(admin, { envelopeId: envelope.id, eventType: "expired", metadata: { expires_at: envelope.expires_at } });
          envelope = { ...envelope, status: "expired" }; expired++;
        }
        if (envelope.status === "expired") {
          if (envelope.expiry_notified_at) continue;
          const unavailable = await notifySenderAndRecipients({ admin, envelope, recipients: [], senderEmail: await senderEmail(admin, envelope.created_by), heading: "Signature request expired", detail: `“${envelope.title}” expired before all parties signed.` });
          emailNotConfigured ||= unavailable;
          if (!unavailable) await admin.from("esign_envelopes").update({ expiry_notified_at: new Date().toISOString() }).eq("id", envelope.id).eq("status", "expired");
          continue;
        }
        if (!reminderDue(envelope)) continue;
        // Do not rotate a usable link when we already know no email can deliver it.
        const missing = ["RESEND_API_KEY", "ESIGN_FROM_EMAIL"].filter(key => !Deno.env.get(key)?.trim());
        if (!(Deno.env.get("PUBLIC_APP_URL")?.trim() || Deno.env.get("APP_URL")?.trim() || req.headers.get("origin"))) missing.push("PUBLIC_APP_URL");
        if (missing.length) {
          emailNotConfigured = true;
          await logEvent(admin, { envelopeId: envelope.id, eventType: "email_failed", metadata: { notification: "scheduled_reminder", reason: "not_configured", missing } });
          continue;
        }
        const { data: rows, error: recipientsError } = await admin.from("esign_recipients").select("*").eq("envelope_id", envelope.id);
        if (recipientsError) throw recipientsError;
        const current = currentRoutingGroup((rows ?? []) as EsignRecipient[], envelope.signing_order);
        if (!current.length) continue;
        const result = await dispatchRoutingGroup({ admin, req, envelope, recipients: current, orgName: await organizationName(admin, organizationId), kind: "remind" });
        emailNotConfigured ||= result.emailNotConfigured;
        if (!result.emailNotConfigured) {
          const { error: updateError } = await admin.from("esign_envelopes").update({ last_reminder_at: new Date().toISOString() }).eq("id", envelope.id).in("status", ["sent", "in_progress"]);
          if (updateError) throw updateError;
          reminded++;
        }
      } catch (error) { failures.push({ envelope_id: envelope.id, error: error instanceof Error ? error.message : "processing_failed" }); }
    }
    if (envelopes.length < 100) break;
    after = envelopes[envelopes.length - 1]?.id ?? null;
    if (!after) break;
  }
  return { throttled: false, reminded, expired, email_not_configured: emailNotConfigured, failures };
}
