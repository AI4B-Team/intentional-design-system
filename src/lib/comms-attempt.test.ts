import { describe, it, expect, vi } from "vitest";
import { recordNotConfiguredAttempt } from "../../supabase/functions/_shared/comms-attempt";

describe("unconfigured sending audit", () => {
  it.each(["email", "sms"] as const)("records an %s_not_configured attempt for the authenticated workspace", async (channel) => {
    const insert = vi.fn().mockResolvedValue({ error: null });
    await recordNotConfiguredAttempt(insert, {
      organizationId: "workspace-a", userId: "user-a", channel,
      recipient: channel === "email" ? "recipient@example.com" : "+15555550123",
      entityId: "contact-a", contactName: "Example Contact", missing: ["provider"],
    });
    expect(insert).toHaveBeenCalledOnce();
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      organization_id: "workspace-a", user_id: "user-a", action: `${channel}_not_configured`,
      entity_id: "contact-a", metadata: expect.objectContaining({ status: "not_configured", missing: ["provider"] }),
    }));
  });

  it("does not report an attempt as logged when its save fails", async () => {
    await expect(recordNotConfiguredAttempt(async () => ({ error: { message: "write failed" } }), {
      organizationId: "workspace-a", userId: "user-a", channel: "sms", recipient: "+15555550123", missing: ["provider"],
    })).rejects.toThrow("write failed");
  });
});