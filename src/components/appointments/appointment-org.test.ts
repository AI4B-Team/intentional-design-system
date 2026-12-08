import { describe, expect, it, vi } from "vitest";
import { resolveAppointmentOrganization } from "../../../supabase/functions/_shared/appointment-org";

function client(result: { data: { organization_id: string | null } | null; error: unknown }) {
  const single = vi.fn().mockResolvedValue(result);
  const eq = vi.fn().mockReturnValue({ single });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  return { from, select, eq };
}
describe("Integration Appointment Workspace", () => {
  it("keeps an existing connection or call workspace without a lookup", async () => {
    const db = client({ data: null, error: null });
    expect(await resolveAppointmentOrganization(db, "connection-org", "property-1")).toBe("connection-org");
    expect(db.from).not.toHaveBeenCalled();
  });
  it("resolves a null workspace from properties.organization_id", async () => {
    const db = client({ data: { organization_id: "property-org" }, error: null });
    expect(await resolveAppointmentOrganization(db, null, "property-1")).toBe("property-org");
    expect(db.from).toHaveBeenCalledWith("properties");
    expect(db.eq).toHaveBeenCalledWith("id", "property-1");
  });
  it("logs a failed property lookup without inventing a workspace", async () => {
    const error = { message: "Property missing" };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await resolveAppointmentOrganization(client({ data: null, error }), null, "missing")).toBeNull();
      expect(log).toHaveBeenCalledWith("Failed to resolve appointment workspace:", error);
    } finally { log.mockRestore(); }
  });
  it("does not query a property when the appointment has no property link", async () => {
    const db = client({ data: null, error: null });
    expect(await resolveAppointmentOrganization(db, null, null)).toBeNull();
    expect(db.from).not.toHaveBeenCalled();
  });
});