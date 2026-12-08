import { describe, it, expect, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { interpretCommsResponse, NOT_CONFIGURED_MESSAGES } from "./comms-send";

describe("interpretCommsResponse", () => {
  it("reports success only when the provider accepted the message", () => {
    expect(interpretCommsResponse("email", { ok: true, status: "sent" })).toEqual({ ok: true });
    expect(interpretCommsResponse("email", {}).ok).toBe(false);
    expect(interpretCommsResponse("sms", null).ok).toBe(false);
  });
  it("shows the honest not-configured message for email", () => {
    const r = interpretCommsResponse("email", { error: "not_configured" });
    expect(r).toEqual({ ok: false, notConfigured: true, message: NOT_CONFIGURED_MESSAGES.email });
    expect(NOT_CONFIGURED_MESSAGES.email).toContain("RESEND_API_KEY");
  });
  it("surfaces provider errors to the user", () => {
    const r = interpretCommsResponse("sms", { error: "provider_error", message: "SMS provider error [400]: invalid To" });
    expect(r).toEqual({ ok: false, message: "SMS provider error [400]: invalid To" });
  });
});
