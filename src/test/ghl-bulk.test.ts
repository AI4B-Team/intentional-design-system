import { beforeEach, describe, expect, it, vi } from "vitest";
const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
vi.mock("@/lib/activeOrganization", () => ({ getActiveOrganizationId: () => "org" }));
import { pushGHLLeads, syncPropertyToGHL } from "@/lib/ghl-sync";

describe("GHL bulk chunking", () => {
  beforeEach(() => { invoke.mockReset(); });
  it.each(["property", "deal_source"] as const)("chunks 1,201 %s IDs at 500 and aggregates progress and skips", async (recordType) => {
    const batches = new Map<string, number>();
    invoke.mockImplementation(async (_name, { body }) => {
      if (body.action === "bulk_sync") {
        const id = String(batches.size);
        batches.set(id, body.properties.length - 1);
        return { data: { batch_id: id, queued: body.properties.length - 1, already_pending: 1 } };
      }
      const count = batches.get(body.batch_id) ?? 0;
      return { data: { total: count, pushed: count, failed: 0, pending: 0, errors: [] } };
    });
    const progress = vi.fn();
    const result = await pushGHLLeads(Array.from({ length: 1201 }, (_, i) => String(i)), recordType, progress);
    const pushes = invoke.mock.calls.filter(([, args]) => args.body.action === "bulk_sync");
    expect(pushes.map(([, args]) => args.body.properties.length)).toEqual([500, 500, 201]);
    expect(pushes.every(([, args]) => args.body.record_type === recordType)).toBe(true);
    expect(result).toMatchObject({ queued: 1198, synced: 1198, total: 1198, already_pending: 3, failed: 0, pending: 0 });
    expect(progress.mock.calls.map(([s]) => s.pushed)).toEqual([499, 998, 1198]);
    expect(progress).toHaveBeenLastCalledWith(expect.objectContaining({ already_pending: 3 }));
  });
  it("an empty selection never turns into push-all", async () => {
    expect(await pushGHLLeads([])).toMatchObject({ queued: 0, total: 0 });
    expect(invoke).not.toHaveBeenCalled();
  });
  it("a single already-pending lead does not claim successful delivery", async () => {
    invoke.mockImplementation(async (_name, { body }) => ({ data: body.action === "bulk_sync"
      ? { batch_id: "batch", queued: 0, already_pending: 1 }
      : { total: 0, pushed: 0, failed: 0, pending: 0, errors: [] } }));
    await expect(syncPropertyToGHL("lead")).rejects.toThrow("already has a pending push");
  });
});