import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { GHLPushButton } from "@/components/settings/ghl/GHLPushButton";
const { push, count, invalidate } = vi.hoisted(() => ({ push: vi.fn(), count: vi.fn(), invalidate: vi.fn() }));
vi.mock("@/hooks/useGHLIntegration", () => ({
  useGHLConnection: () => ({ data: { is_active: true, has_token: true } }),
  useGHLUnpushedCount: () => ({ data: 900, refetch: count }),
}));
vi.mock("@/lib/ghl-sync", () => ({ pushGHLLeads: push }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: invalidate }) }));
describe("GHL push-all consent", () => {
  beforeEach(() => {
    push.mockReset().mockResolvedValue({});
    count.mockReset().mockResolvedValue({ data: 900 });
  });
  afterEach(cleanup);
  it("does not push until confirmation, and cancellation makes no push", async () => {
    render(<MemoryRouter><GHLPushButton allUnpushed /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /Push all unpushed leads/i }));
    await screen.findByRole("alertdialog");
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Push all unpushed leads/i }));
    await screen.findByRole("alertdialog");
    fireEvent.click(screen.getByRole("button", { name: "Confirm Push" }));
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(push).toHaveBeenCalledWith(undefined, "property", expect.any(Function), "bulk_sync");
  });
  it("does not push when the fresh count fails", async () => {
    count.mockResolvedValue({ error: new Error("offline") });
    render(<MemoryRouter><GHLPushButton allUnpushed /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /Push all unpushed leads/i }));
    await screen.findByRole("alert");
    expect(push).not.toHaveBeenCalled();
  });
});