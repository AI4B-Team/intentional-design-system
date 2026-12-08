import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type CommsChannel = "email" | "sms";

export interface CommsSendInput {
  organizationId: string;
  channel: CommsChannel;
  to: string;
  subject?: string;
  body: string;
  contactName?: string;
  entityType?: string;
  entityId?: string;
  propertyId?: string;
}

export type CommsSendResult = { ok: true; message?: undefined; notConfigured?: undefined } | { ok: false; message: string; notConfigured?: boolean };

export const NOT_CONFIGURED_MESSAGES: Record<CommsChannel, string> = {
  email: "Email sending isn't set up yet: add RESEND_API_KEY in project secrets",
  sms: "Text messaging isn't set up yet: connect Twilio and add a Twilio phone number for this workspace",
};

/** Turns the comms-send response into an honest result. Never reports success unless the provider accepted it. */
export function interpretCommsResponse(channel: CommsChannel, payload: any): CommsSendResult {
  if (payload?.ok === true && payload?.status === "sent") return { ok: true };
  if (payload?.error === "not_configured") return { ok: false, notConfigured: true, message: NOT_CONFIGURED_MESSAGES[channel] };
  const msg = typeof payload?.message === "string" && payload.message ? payload.message : null;
  return { ok: false, message: msg ?? `Couldn't send the ${channel === "email" ? "email" : "text message"}. Please try again.` };
}

export async function sendComms(input: CommsSendInput): Promise<CommsSendResult> {
  const { data, error } = await supabase.functions.invoke("comms-send", {
    body: {
      organization_id: input.organizationId,
      channel: input.channel,
      to: input.to,
      subject: input.subject,
      body: input.body,
      contact_name: input.contactName,
      entity_type: input.entityType,
      entity_id: input.entityId,
      property_id: input.propertyId,
    },
  });
  if (error) {
    let payload: any = null;
    if (error instanceof FunctionsHttpError) {
      try { payload = await error.context.json(); } catch { /* ignore */ }
    }
    return interpretCommsResponse(input.channel, payload ?? { message: error.message });
  }
  return interpretCommsResponse(input.channel, data);
}
