import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OrganizationProvider, useOrganization } from "./OrganizationContext";

const mocks = vi.hoisted(() => ({
  auth: { user: { id: "user-a" } as { id: string } | null, loading: false },
  fetch: vi.fn(),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => mocks.auth }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const chain = {
        select: () => chain, eq: () => chain, order: () => chain,
        update: () => chain,
        abortSignal: (signal: AbortSignal) => mocks.fetch(signal),
      };
      return chain;
    },
  },
}));

let state: ReturnType<typeof useOrganization>;
function Probe() { state = useOrganization(); return null; }
const row = {
  id: "member-a", organization_id: "org-a", user_id: "user-a", role: "member",
  organizations: { id: "org-a", name: "Workspace A" },
};
async function flush() { await act(async () => { await Promise.resolve(); }); }

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  mocks.auth.user = { id: "user-a" };
  mocks.fetch.mockReset().mockResolvedValue({ data: [row], error: null });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("Workspace Loading Reliability", () => {
  it("does not refetch memberships when a refreshed session has the same user ID", async () => {
    const tree = <OrganizationProvider><Probe /></OrganizationProvider>;
    const view = render(tree);
    await flush();
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    mocks.auth.user = { id: "user-a" };
    view.rerender(<OrganizationProvider><Probe /></OrganizationProvider>);
    await flush();
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(state.loading).toBe(false);
  });

  it("preserves verified workspace data after a failed background refresh", async () => {
    render(<OrganizationProvider><Probe /></OrganizationProvider>);
    await flush();
    mocks.fetch.mockResolvedValueOnce({ data: null, error: new Error("offline") });
    await act(async () => { await state.refreshOrganization(); });
    expect(state.organization?.id).toBe("org-a");
    expect(state.connectionError).toBe(true);
    expect(state.loading).toBe(false);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    expect(state.connectionError).toBe(false);
  });

  it("ends a hung workspace load after 12 seconds instead of leaving the page blocked", async () => {
    mocks.fetch.mockImplementation((signal: AbortSignal) => new Promise((resolve) => {
      signal.addEventListener("abort", () => resolve({ data: null, error: new Error("timeout") }));
    }));
    render(<OrganizationProvider><Probe /></OrganizationProvider>);
    expect(state.loading).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(12_000); });
    expect(state.loading).toBe(false);
    expect(state.connectionError).toBe(true);
    expect(state.organization).toBeNull();
  });

  it("never trusts a stored workspace role or an old user's pending response", async () => {
    localStorage.setItem("df_org_cache:user-a", JSON.stringify([{ ...row, role: "owner" }]));
    let resolveOld: ((result: unknown) => void) | undefined;
    mocks.fetch.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
    const view = render(<OrganizationProvider><Probe /></OrganizationProvider>);
    expect(state.membership).toBeNull();
    expect(state.canManageSettings).toBe(false);
    mocks.auth.user = { id: "user-b" };
    mocks.fetch.mockResolvedValueOnce({ data: [], error: null });
    view.rerender(<OrganizationProvider><Probe /></OrganizationProvider>);
    await flush();
    await act(async () => { resolveOld?.({ data: [row], error: null }); });
    expect(state.organization).toBeNull();
    expect(state.membership).toBeNull();
  });
});