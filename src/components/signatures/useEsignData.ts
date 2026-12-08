import { esignDocumentUrl } from "@/lib/esign-url";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrganizationId } from "@/hooks/useOrganizationId";
import type { SignatureRequest, SignatureStatus } from "./signature-request-types";
import type { EsignEnvelope, EsignRecipient } from "./esign-types";

const date = (value: string | null) => value ? new Date(value) : undefined;
const statusMap: Record<EsignEnvelope["status"], SignatureStatus> = {
  draft: "draft", sent: "pending", in_progress: "pending", completed: "signed",
  declined: "declined", voided: "voided", expired: "expired",
};

export async function invokeEsign<T>(functionName: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(functionName, { body });
  if (error) {
    let message = error.message;
    try {
      const response = (error as typeof error & { context?: Response }).context;
      const payload = response ? await response.json() as { message?: string; error?: string } : null;
      message = payload?.message || payload?.error || message;
    } catch { /* Keep the client error when the response body is unavailable. */ }
    throw new Error(message);
  }
  if (data?.download_url) data.download_url = esignDocumentUrl(data.download_url, import.meta.env.VITE_SUPABASE_URL);
  return data as T;
}

export function useEsignData() {
  const organizationId = useCurrentOrganizationId();
  return useQuery({
    queryKey: ["esign-envelopes", organizationId],
    enabled: !!organizationId,
    refetchInterval: 30_000,
    queryFn: async (): Promise<SignatureRequest[]> => {
      if (!organizationId) return [];
      const [{ data: envelopeData, error: envelopeError }, { data: recipientData, error: recipientError }] = await Promise.all([
        supabase.from("esign_envelopes").select("*").eq("organization_id", organizationId).order("created_at", { ascending: false }),
        supabase.from("esign_recipients").select("id,envelope_id,organization_id,name,email,role,routing_order,status,is_sender,sent_at,viewed_at,last_viewed_at,view_count,signed_at,declined_at,decline_reason,signer_ip,signer_user_agent").eq("organization_id", organizationId).order("routing_order"),
      ]);
      if (envelopeError) throw envelopeError;
      if (recipientError) throw recipientError;
      const envelopes = (envelopeData ?? []) as unknown as EsignEnvelope[];
      const recipients = (recipientData ?? []) as unknown as EsignRecipient[];
      const propertyIds = [...new Set(envelopes.map((item) => item.property_id).filter(Boolean))] as string[];
      const { data: properties } = propertyIds.length ? await supabase.from("properties").select("id, address, city, state, zip, status").in("id", propertyIds) : { data: [] };
      const propertyMap = new Map((properties ?? []).map((property) => [property.id, property]));
      return envelopes.map((envelope) => {
        const ownRecipients = recipients.filter((recipient) => recipient.envelope_id === envelope.id);
        const primary = ownRecipients.find((recipient) => recipient.role !== "cc") ?? ownRecipients[0];
        const property = envelope.property_id ? propertyMap.get(envelope.property_id) : null;
        const views = ownRecipients.filter((recipient) => recipient.last_viewed_at || recipient.viewed_at).flatMap((recipient) => { const viewed = date(recipient.last_viewed_at || recipient.viewed_at); return viewed ? [viewed] : []; }).sort((a, b) => b.getTime() - a.getTime());
        return {
          id: envelope.id,
          documentName: envelope.title,
          recipientName: primary?.name || "No recipients",
          recipientEmail: primary?.email || "—",
          status: statusMap[envelope.status],
          createdAt: new Date(envelope.created_at),
          sentAt: date(envelope.sent_at),
          signedAt: date(envelope.completed_at),
          expiresAt: date(envelope.expires_at),
          propertyAddress: property ? [property.address, property.city, property.state, property.zip].filter(Boolean).join(", ") : undefined,
          viewedAt: views[0],
          viewCount: ownRecipients.reduce((sum, recipient) => sum + (recipient.view_count || 0), 0),
          templateId: envelope.template_id || undefined,
          dealId: envelope.property_id || undefined,
          dealStatus: property?.status || undefined,
          envelope,
          recipients: ownRecipients,
          workflow: {
            signingOrder: envelope.signing_order,
            signers: ownRecipients.map((recipient) => ({
              id: recipient.id, name: recipient.name, email: recipient.email, role: recipient.role,
              order: recipient.routing_order, status: recipient.status, sentAt: date(recipient.sent_at),
              viewedAt: date(recipient.viewed_at), signedAt: date(recipient.signed_at), declinedAt: date(recipient.declined_at),
              declineReason: recipient.decline_reason || undefined, viewCount: recipient.view_count || 0,
              ipAddress: recipient.signer_ip || undefined,
            })),
            reminders: { enabled: !!envelope.reminder_frequency_days, frequency: envelope.reminder_frequency_days === 1 ? "daily" : envelope.reminder_frequency_days === 7 ? "weekly" : "every_2_days", maxReminders: 0, remindersSent: 0, lastReminderAt: date(envelope.last_reminder_at) },
            expirationDays: 30,
            auditTrail: [],
          },
        } satisfies SignatureRequest;
      });
    },
  });
}
