import { describe, expect, it, vi } from "vitest";
import { queueService } from "../../supabase/functions/ghl-sync/queue";

describe("GHL enqueue and idle drain", () => {
  it("skips pending/processing conflicts and queues the rest of a bulk batch", async () => {
    const records = [{ id: "pending" }, { id: "new" }, { id: "processing" }, { id: "new2" }];
    const insert = vi.fn().mockImplementation(({ record_id }) => Promise.resolve({
      error: ["pending", "processing"].includes(record_id) ? { code: "23505" } : null,
    }));
    const updated: string[] = [];
    const admin = { from: vi.fn((name) => name === "ghl_push_queue" ? { insert } : {
      select: () => ({ eq: () => ({ in: async () => ({ data: records }) }) }),
      update: () => ({ eq: (_field: string, id: string) => {
        updated.push(id);
        return { eq: async () => ({ error: null }) };
      } }),
    }) };
    const queue = queueService(admin, "org", "user", vi.fn(), vi.fn());
    expect(await queue.enqueue("property", records.map((r) => r.id), "batch"))
      .toEqual({ queued: 2, already_pending: 2 });
    expect(insert).toHaveBeenCalledTimes(4);
    expect(updated).toEqual(["new", "new2"]);
  });

  it("returns from an empty queue with one count query and no claim or provider call", async () => {
    const select = vi.fn().mockReturnValue({ in: vi.fn().mockResolvedValue({ count: 0, error: null }) });
    const rpc = vi.fn();
    const admin = { from: vi.fn().mockReturnValue({ select }), rpc };
    const connection = vi.fn();
    const provider = vi.fn();
    expect(await queueService(admin, "", "", connection, provider).drain())
      .toEqual({ pushed: 0, failed: 0, processed: 0 });
    expect(admin.from).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenCalledWith("id", { count: "exact", head: true });
    expect(rpc).not.toHaveBeenCalled();
    expect(connection).not.toHaveBeenCalled();
    expect(provider).not.toHaveBeenCalled();
  });
});