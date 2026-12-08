import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useCurrentOrganizationId } from "@/hooks/useOrganizationId";
import {
  appointmentSchema,
  reminderDue,
  type Appointment,
  type AppointmentInput,
} from "@/components/appointments/appointment-helpers";
import { toast } from "sonner";

export function useAppointments() {
  const org = useCurrentOrganizationId();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["appointments", org, user?.id],
    enabled: !!org && !!user,
    queryFn: async () => {
      if (!org || !user) throw new Error("Select a workspace");
      const rows: Appointment[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase
          .from("appointments")
          .select(
            "*, properties(id,address,city,ghl_contact_id), deal_sources(id,name,phone)",
          )
          .eq("organization_id", org)
          .order("scheduled_time")
          .order("id")
          .range(offset, offset + 499);
        if (error) throw error;
        rows.push(...(data as Appointment[]));
        if (data.length < 500) break;
      }
      return rows;
    },
    refetchInterval: 5 * 60 * 1000,
  });
  useEffect(() => {
    if (!org || !user) return;
    let active = true;
    const check = async () => {
      if (!query.data?.some((a) => reminderDue(a, user.id))) return;
      const { data, error } = await supabase.rpc(
        "appointment_in_app_reminders",
        { p_org: org },
      );
      if (!active) return;
      if (error) {
        toast.error("Appointment reminder could not be saved", {
          description: error.message,
        });
        return;
      }
      if (data > 0) {
        toast.info(`${data} Appointment Reminder${data === 1 ? "" : "s"}`);
        void queryClient.invalidateQueries({ queryKey: ["appointments", org] });
        void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), 60000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [org, user, query.data, queryClient]);
  return query;
}
export function useSaveAppointment() {
  const org = useCurrentOrganizationId();
  const { user } = useAuth();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      values,
    }: {
      id?: string;
      values: AppointmentInput;
    }) => {
      if (!org || !user) throw new Error("Select a workspace");
      const input = appointmentSchema.parse(values);
      const result = id
        ? await supabase
            .from("appointments")
            .update({ ...input, updated_by: user.id })
            .eq("organization_id", org)
            .eq("id", id)
            .select()
            .single()
        : await supabase
            .from("appointments")
            .insert({
              ...input,
              scheduled_time: values.scheduled_time,
              organization_id: org,
              created_by: user.id,
            })
            .select()
            .single();
      if (result.error) throw result.error;
      return result.data;
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["appointments", org] }),
        client.invalidateQueries({ queryKey: ["calendar-events", org] }),
        client.invalidateQueries({ queryKey: ["property-appointments"] }),
      ]);
    },
  });
}
export function useAppointmentPicker(
  kind: "properties" | "deal_sources",
  search: string,
) {
  const org = useCurrentOrganizationId();
  return useQuery({
    queryKey: ["appointment-picker", org, kind, search],
    enabled: !!org,
    queryFn: async () => {
      if (!org) return [];
      const term = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
      if (kind === "properties") {
        const { data, error } = await supabase
          .from("properties")
          .select("id,address,city")
          .eq("organization_id", org)
          .ilike("address", term)
          .order("address")
          .limit(50);
        if (error) throw error;
        return data.map((p) => ({
          id: p.id,
          name: `${p.address}${p.city ? `, ${p.city}` : ""}`,
        }));
      }
      const { data, error } = await supabase
        .from("deal_sources")
        .select("id,name")
        .eq("organization_id", org)
        .ilike("name", term)
        .order("name")
        .limit(50);
      if (error) throw error;
      return data;
    },
  });
}
export function useAppointmentMembers() {
  const org = useCurrentOrganizationId();
  const { user } = useAuth();
  return useQuery({
    queryKey: ["appointment-members", org],
    enabled: !!org,
    queryFn: async () => {
      if (!org) return [];
      const { data, error } = await supabase
        .from("organization_members")
        .select("user_id,role")
        .eq("organization_id", org)
        .eq("status", "active");
      if (error) throw error;
      return data.map((m) => ({
        id: m.user_id,
        name:
          m.user_id === user?.id
            ? "Me"
            : `${labelRole(m.role)} · ${m.user_id.slice(0, 8)}`,
      }));
    },
  });
}
function labelRole(role: string) {
  return role.charAt(0).toUpperCase() + role.slice(1);
}
