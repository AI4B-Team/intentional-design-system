import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), error: vi.fn(), info: vi.fn(), success: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "user-a" } }) }));
vi.mock("@/hooks/useOrganizationId", () => ({ useOrganizationContext: () => ({ organizationId: "workspace-a" }) }));
vi.mock("@/lib/emitHubEvent", () => ({ emitHubEvent: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: mocks.error, info: mocks.info, success: mocks.success } }));
import { useDialer } from "./useDialer";

describe("real calling only", () => {
  beforeEach(() => vi.clearAllMocks());

  it("does not start a call when Twilio is not configured", async () => {
    mocks.invoke.mockResolvedValue({ data: { code: "TWILIO_NOT_CONFIGURED" }, error: null });
    const { result } = renderHook(() => useDialer());
    await act(async () => { await result.current.initialize(); });
    await act(async () => { expect(await result.current.makeCall({ phoneNumber: "+15555550123" })).toBeNull(); });
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    expect(mocks.invoke).toHaveBeenCalledWith("twilio-token");
    expect(result.current.isConfigured).toBe(false);
    expect(result.current.isOnCall).toBe(false);
    expect(result.current.currentCall).toBeNull();
    expect(result.current.callStatus).toBe("idle");
  });

  it("rejects a response without a real provider call identifier", async () => {
    mocks.invoke.mockResolvedValueOnce({ data: { token: "test-token" }, error: null })
      .mockResolvedValueOnce({ data: { callId: "call-a" }, error: null });
    const { result } = renderHook(() => useDialer());
    await act(async () => { await result.current.initialize(); });
    await act(async () => { expect(await result.current.makeCall({ phoneNumber: "+15555550123" })).toBeNull(); });
    expect(result.current.isOnCall).toBe(false);
    expect(result.current.currentCall).toBeNull();
    expect(result.current.callStatus).toBe("idle");
  });
});