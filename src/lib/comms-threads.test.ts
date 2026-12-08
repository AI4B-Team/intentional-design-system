import { describe, it, expect } from "vitest";
import { buildContactThreads } from "./comms-threads";

describe("buildContactThreads", () => {
  it("returns no contacts when there is no real data", () => {
    expect(buildContactThreads([], [], [])).toEqual([]);
  });
  it("attaches messages and calls to the matching contact by phone or email", () => {
    const threads = buildContactThreads(
      [{ id: "c1", name: "Ana Diaz", phone: "(813) 555-0100", email: "ana@example.com" }],
      [
        { id: "m1", channel: "sms", direction: "inbound", body: "Hi", contact_phone: "+18135550100", created_at: "2026-12-01T10:00:00Z", is_read: false },
        { id: "m2", channel: "email", direction: "outbound", body: "Offer", contact_email: "ANA@example.com", created_at: "2026-12-02T10:00:00Z" },
      ],
      [{ id: "k1", phone_number: "8135550100", created_at: "2026-12-03T10:00:00Z", talk_time_seconds: 65 }],
    );
    expect(threads).toHaveLength(1);
    expect(threads[0].activities.map((a) => a.id)).toEqual(["m1", "m2", "k1"]);
    expect(threads[0].unread).toBe(true);
  });
  it("creates a thread for messages from unknown senders", () => {
    const t = buildContactThreads([], [{ id: "m1", channel: "sms", direction: "inbound", contact_phone: "7275550199", contact_name: "Lee", created_at: "2026-12-01T00:00:00Z" }], []);
    expect(t[0].name).toBe("Lee");
    expect(t[0].dbId).toBeUndefined();
  });
});
