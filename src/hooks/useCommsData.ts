import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useOrganizationContext } from "@/hooks/useOrganizationId";
import type { CallbackRow } from "@/lib/callbacks";

/** Real, org-scoped data for the dialer, callbacks, scripts and inbox. */

export function useRecentCalls(limit = 10) {
  const { organizationId } = useOrganizationContext();
  return useQuery({
    queryKey: ["recent-calls", organizationId, limit],
    enabled: !!organizationId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("calls")
        .select("id, contact_name, phone_number, status, disposition, duration_seconds, talk_time_seconds, created_at, initiated_at, direction")
        .eq("organization_id", organizationId!)
        .or("status.is.null,status.neq.scheduled")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useScheduledCallbacks() {
  const { organizationId } = useOrganizationContext();
  return useQuery({
    queryKey: ["scheduled-callbacks", organizationId],
    enabled: !!organizationId,
    queryFn: async (): Promise<CallbackRow[]> => {
      const { data, error } = await supabase
        .from("calls")
        .select("id, contact_name, phone_number, follow_up_date, follow_up_time, follow_up_notes, disposition, property_id")
        .eq("organization_id", organizationId!)
        .not("follow_up_date", "is", null)
        .is("follow_up_completed_at", null)
        .order("follow_up_date", { ascending: true })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as CallbackRow[];
    },
  });
}

function useInvalidateCallbacks() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["scheduled-callbacks"] });
    qc.invalidateQueries({ queryKey: ["calendar-events"] });
    qc.invalidateQueries({ queryKey: ["recent-calls"] });
  };
}

export function useScheduleCallback() {
  const { user } = useAuth();
  const { organizationId } = useOrganizationContext();
  const invalidate = useInvalidateCallbacks();
  return useMutation({
    mutationFn: async (input: {
      callId?: string; contactName: string; phone: string; date: string; time?: string; notes?: string; propertyId?: string;
    }) => {
      if (!user || !organizationId) throw new Error("Not signed in to a workspace");
      const fields = {
        follow_up_date: input.date,
        follow_up_time: input.time || null,
        follow_up_notes: input.notes || null,
        follow_up_completed_at: null,
      };
      if (input.callId) {
        const { error } = await supabase.from("calls").update(fields).eq("id", input.callId);
        if (error) throw error;
        return;
      }
      const { error } = await supabase.from("calls").insert({
        ...fields,
        user_id: user.id,
        organization_id: organizationId,
        contact_name: input.contactName,
        phone_number: input.phone,
        property_id: input.propertyId || null,
        direction: "outbound",
        status: "scheduled",
      });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

export function useCompleteCallback() {
  const invalidate = useInvalidateCallbacks();
  return useMutation({
    mutationFn: async (callId: string) => {
      const { error } = await supabase.from("calls").update({ follow_up_completed_at: new Date().toISOString() }).eq("id", callId);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

export function useCallScripts() {
  const { organizationId } = useOrganizationContext();
  return useQuery({
    queryKey: ["call-scripts", organizationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("call_scripts")
        .select("id, name, category, description, is_system, is_active, success_rate")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useCallQueuesList() {
  const { organizationId } = useOrganizationContext();
  return useQuery({
    queryKey: ["call-queues", organizationId],
    enabled: !!organizationId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("call_queues")
        .select("id, name, status, total_contacts, contacts_completed, contacts_remaining")
        .eq("organization_id", organizationId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useQueueContacts(queueId: string | null) {
  return useQuery({
    queryKey: ["dialer-queue-contacts", queueId],
    enabled: !!queueId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("call_queue_contacts")
        .select("id, contact_name, phone_number, property_address, property_city, property_state, property_id, status, attempt_count, last_disposition, last_attempt_at, position")
        .eq("queue_id", queueId!)
        .order("position", { ascending: true })
        .limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInboxMessages() {
  const { organizationId } = useOrganizationContext();
  return useQuery({
    queryKey: ["inbox-messages", organizationId],
    enabled: !!organizationId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("inbox_messages")
        .select("id, channel, direction, subject, body, contact_name, contact_email, contact_phone, contact_type, created_at, is_read, is_starred, is_archived, property_id, metadata")
        .eq("organization_id", organizationId!)
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useOrgCalls(limit = 500) {
  const { organizationId } = useOrganizationContext();
  return useQuery({
    queryKey: ["org-calls", organizationId, limit],
    enabled: !!organizationId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("calls")
        .select("id, contact_name, phone_number, to_number, status, disposition, disposition_category, duration_seconds, talk_time_seconds, notes, transcription, created_at, direction, queue_id")
        .eq("organization_id", organizationId!)
        .or("status.is.null,status.neq.scheduled")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Today's calls for the signed-in user's workspace. */
export function useTodayCalls() {
  const { organizationId } = useOrganizationContext();
  return useQuery({
    queryKey: ["today-calls", organizationId],
    enabled: !!organizationId,
    queryFn: async () => {
      const start = new Date(); start.setHours(0, 0, 0, 0);
      const { data, error } = await supabase
        .from("calls")
        .select("status, disposition, disposition_category, duration_seconds, talk_time_seconds, created_at")
        .eq("organization_id", organizationId!)
        .or("status.is.null,status.neq.scheduled")
        .gte("created_at", start.toISOString());
      if (error) throw error;
      return data ?? [];
    },
  });
}
