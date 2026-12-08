import { supabase } from "@/integrations/supabase/client";
import { getActiveOrganizationId } from "@/lib/activeOrganization";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
export interface GHLSyncResult {
  success: boolean;
  ghl_id?: string;
  ghl_appointment_id?: string;
  error?: string;
  batch_id?: string;
}
export interface BulkSyncResult {
  success: boolean;
  queued: number;
  already_pending: number;
  synced: number;
  failed: number;
  pending: number;
  total: number;
  errors: Array<{ property_id: string; error: string }>;
}
export interface GHLBatchStatus {
  already_pending?: number;
  total: number;
  pushed: number;
  failed: number;
  pending: number;
  errors: BulkSyncResult["errors"];
}
export interface GHLWorkflow {
  id: string;
  name: string;
}
export async function callGHLSync<T = Record<string, unknown>>(
  action: string,
  data: Record<string, unknown> = {},
): Promise<T> {
  const organizationId = getActiveOrganizationId();
  if (!organizationId) throw new Error("Choose a workspace first");
  const { data: result, error } = await supabase.functions.invoke("ghl-sync", {
    body: { action, organization_id: organizationId, ...data },
  });
  if (error) {
    let message = "GHL request failed. Please retry.";
    if (error.context instanceof Response) {
      try {
        const body = await error.context.json();
        message = body.error || message;
      } catch {
        /* no provider details */
      }
    }
    throw new Error(message);
  }
  if (result?.error) throw new Error(result.error);
  return result as T;
}
export async function pushGHLLeads(
  ids?: string[],
  recordType: "property" | "deal_source" = "property",
  onProgress?: (status: GHLBatchStatus) => void,
  action = "bulk_sync",
): Promise<BulkSyncResult> {
  const uniqueIds = ids ? [...new Set(ids)] : undefined;
  if (uniqueIds?.length === 0)
    return { success: true, queued: 0, already_pending: 0, synced: 0, failed: 0, pending: 0, total: 0, errors: [] };
  const chunks: Array<string[] | undefined> = uniqueIds
    ? Array.from({ length: Math.ceil(uniqueIds.length / 500) }, (_, i) => uniqueIds.slice(i * 500, (i + 1) * 500))
    : [undefined];
  const batches: Array<{ id: string; status: GHLBatchStatus }> = [];
  let queued = 0;
  let alreadyPending = 0;
  const aggregate = (): GHLBatchStatus => batches.reduce<GHLBatchStatus>(
    (sum, batch) => ({
      total: sum.total + batch.status.total,
      pushed: sum.pushed + batch.status.pushed,
      failed: sum.failed + batch.status.failed,
      pending: sum.pending + batch.status.pending,
      errors: [...sum.errors, ...batch.status.errors],
      already_pending: alreadyPending,
    }),
    { total: 0, pushed: 0, failed: 0, pending: 0, errors: [], already_pending: alreadyPending },
  );
  for (const chunk of chunks) {
    const started = await callGHLSync<{ batch_id: string; queued: number; already_pending: number }>(action, {
      record_type: recordType,
      ...(chunk ? { properties: chunk } : {}),
    });
    queued += started.queued;
    alreadyPending += started.already_pending;
    const status = await callGHLSync<GHLBatchStatus>("batch_status", { batch_id: started.batch_id });
    batches.push({ id: started.batch_id, status });
    onProgress?.(aggregate());
  }
  const deadline = Date.now() + 120000;
  let status = aggregate();
  while (status.pending > 0 && Date.now() < deadline) {
    await callGHLSync("drain_queue");
    for (const batch of batches) {
      if (batch.status.pending > 0)
        batch.status = await callGHLSync<GHLBatchStatus>("batch_status", { batch_id: batch.id });
    }
    status = aggregate();
    onProgress?.(status);
    if (status.pending > 0)
      await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return {
    success: status.failed === 0 && status.pending === 0 && alreadyPending === 0,
    queued,
    already_pending: alreadyPending,
    synced: status.pushed,
    failed: status.failed,
    pending: status.pending,
    total: status.total,
    errors: status.errors,
  };
}
export const bulkSyncToGHL = (ids?: string[]) => pushGHLLeads(ids);
export async function syncPropertyToGHL(
  propertyId: string,
): Promise<GHLSyncResult> {
  const result = await pushGHLLeads([propertyId]);
  if (!result.success)
    throw new Error(
      result.errors[0]?.error ||
        (result.already_pending
          ? "This lead already has a pending push; use Resume Pending in the Push Log"
          : result.pending
          ? "Push pending; check the Push Log and retry later"
          : "Push failed"),
    );
  return { success: true };
}
export const syncAppointmentToGHL = (appointmentId: string) =>
  callGHLSync<GHLSyncResult>("sync_appointment", {
    appointment_id: appointmentId,
  });
export const triggerGHLWorkflow = (propertyId: string, workflowId: string) =>
  callGHLSync<{ success: boolean }>("trigger_workflow", {
    property_id: propertyId,
    workflow_id: workflowId,
  });
export function useSyncPropertyToGHL() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: syncPropertyToGHL,
    onSuccess: () => {
      toast.success("Lead pushed to GoHighLevel");
      client.invalidateQueries({ queryKey: ["property"] });
      client.invalidateQueries({ queryKey: ["properties"] });
      client.invalidateQueries({ queryKey: ["ghl-sync-logs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
}
export function useSyncAppointmentToGHL() {
  return useMutation({
    mutationFn: syncAppointmentToGHL,
    onSuccess: () => toast.success("Appointment pushed to GoHighLevel"),
    onError: (e: Error) => toast.error(e.message),
  });
}
export function useTriggerGHLWorkflow() {
  return useMutation({
    mutationFn: ({
      propertyId,
      workflowId,
    }: {
      propertyId: string;
      workflowId: string;
    }) => triggerGHLWorkflow(propertyId, workflowId),
    onSuccess: () => toast.success("Workflow triggered in GoHighLevel"),
    onError: (e: Error) => toast.error(e.message),
  });
}
export function useBulkSyncToGHL() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: bulkSyncToGHL,
    onSettled: () => {
      client.invalidateQueries({ queryKey: ["properties"] });
      client.invalidateQueries({ queryKey: ["ghl-sync-logs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
}
export const GHL_WORKFLOWS: GHLWorkflow[] = [];
