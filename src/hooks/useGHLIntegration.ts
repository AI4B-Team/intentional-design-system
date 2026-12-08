import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrganizationId } from "@/hooks/useOrganizationId";
import { callGHLSync } from "@/lib/ghl-sync";
import { toast } from "sonner";
export interface GHLSettings {
  auto_push?: boolean;
  create_opportunity?: boolean;
  pipeline_id?: string;
  pipeline_stage_id?: string;
  calendar_id?: string;
}
export interface GHLConnection {
  id: string;
  organization_id: string;
  user_id: string;
  location_id: string | null;
  account_name: string | null;
  is_active: boolean;
  has_token: boolean;
  token_last4: string | null;
  settings: GHLSettings;
  field_mappings: Record<string, string>;
  last_sync_at: string | null;
}
export interface GHLSyncLog {
  id: string;
  record_type: string;
  record_id: string | null;
  ghl_id: string | null;
  status: "success" | "failed" | "skipped";
  error_message: string | null;
  created_at: string;
  sync_type: string;
  direction: string;
}
export interface GHLPipeline {
  id: string;
  name: string;
  stages: { id: string; name: string }[];
}
export interface GHLCustomField {
  id: string;
  name: string;
  dataType: string;
}
export const GHL_SAFE_COLUMNS =
  "id,organization_id,user_id,location_id,account_name,is_active,has_token,token_last4,settings,field_mappings,last_sync_at";
export function useGHLConnection() {
  const org = useCurrentOrganizationId();
  return useQuery({
    queryKey: ["ghl-connection", org],
    enabled: !!org,
    queryFn: async () => {
      if (!org) return null;
      const { data, error } = await supabase
        .from("ghl_connections")
        .select(GHL_SAFE_COLUMNS)
        .eq("organization_id", org)
        .order("is_active", { ascending: false })
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as GHLConnection | null;
    },
  });
}
export function useGHLSyncLogs(limit = 100, status = "all", date = "") {
  const org = useCurrentOrganizationId();
  return useQuery({
    queryKey: ["ghl-sync-logs", org, limit, status, date],
    enabled: !!org,
    queryFn: async () => {
      if (!org) return [];
      let query = supabase
        .from("ghl_sync_log")
        .select("*")
        .eq("organization_id", org)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (status !== "all") query = query.eq("status", status);
      if (date)
        query = query
          .gte("created_at", `${date}T00:00:00.000Z`)
          .lt(
            "created_at",
            new Date(
              new Date(`${date}T00:00:00.000Z`).getTime() + 86400000,
            ).toISOString(),
          );
      const { data, error } = await query;
      if (error) throw error;
      return data as GHLSyncLog[];
    },
  });
}
export function useGHLUnpushedCount(enabled: boolean) {
  const org = useCurrentOrganizationId();
  return useQuery({
    queryKey: ["ghl-unpushed-count", org],
    enabled: enabled && !!org,
    queryFn: async () => {
      if (!org) throw new Error("Choose a workspace first");
      const { count, error } = await supabase
        .from("properties")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", org)
        .is("ghl_contact_id", null);
      if (error) throw error;
      return count ?? 0;
    },
  });
}
function useGHLAction<T>(action: string, message?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: T) =>
      callGHLSync(action, body as Record<string, unknown>),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["ghl-connection"] });
      if (message) toast.success(message);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}
export function useConnectGHL() {
  const mutation = useGHLAction<{ token: string; location_id: string }>(
    "connect",
    "GoHighLevel connection verified",
  );
  return {
    ...mutation,
    mutateAsync: ({
      apiKey,
      locationId,
    }: {
      apiKey: string;
      locationId: string;
    }) => mutation.mutateAsync({ token: apiKey, location_id: locationId }),
  };
}
export function useDisconnectGHL() {
  const mutation = useGHLAction<Record<string, never>>(
    "disconnect",
    "GoHighLevel disconnected",
  );
  return { ...mutation, mutate: () => mutation.mutate({}) };
}
export const useUpdateGHLSettings = () =>
  useGHLAction<{
    settings?: GHLSettings;
    field_mappings?: Record<string, string>;
  }>("update_settings", "GHL settings saved");
export function useTestGHLConnection() {
  return useGHLAction<Record<string, never>>(
    "test_connection",
    "GHL connection verified",
  );
}
export function useGHLPipelines(enabled: boolean) {
  const org = useCurrentOrganizationId();
  return useQuery({
    queryKey: ["ghl-pipelines", org],
    enabled: enabled && !!org,
    queryFn: () => callGHLSync<{ pipelines: GHLPipeline[] }>("list_pipelines"),
  });
}
export function useGHLCustomFields(enabled: boolean) {
  const org = useCurrentOrganizationId();
  return useQuery({
    queryKey: ["ghl-custom-fields", org],
    enabled: enabled && !!org,
    queryFn: () =>
      callGHLSync<{ customFields: GHLCustomField[] }>("list_custom_fields"),
  });
}
