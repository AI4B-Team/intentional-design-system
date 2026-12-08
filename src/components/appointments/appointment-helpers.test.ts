import { describe, expect, it } from "vitest";
import {
  appointmentSchema,
  appointmentStats,
  filterAppointments,
  reminderDue,
  localDateTime,
  appointmentSubject,
  appointmentHref,
  unrepresentedAppointments,
  type Appointment,
} from "./appointment-helpers";
const now = new Date("2026-12-08T12:00:00Z");
const row = (overrides: Partial<Appointment> = {}): Appointment => ({
  id: "a",
  title: "Seller Meeting",
  appointment_type: "meeting",
  scheduled_time: "2026-12-08T12:30:00Z",
  duration_minutes: 30,
  status: "scheduled",
  organization_id: "01000000-0000-4000-8000-000000000001",
  created_by: "00000000-0000-4000-8000-000000000001",
  assigned_to: "00000000-0000-4000-8000-000000000001",
  property_id: null,
  contact_id: null,
  notes: null,
  outcome: null,
  created_at: null,
  updated_by: null,
  reminder_minutes: 60,
  reminder_sent_at: null,
  properties: null,
  deal_sources: null,
  ...overrides,
});
describe("Appointment Data Rules", () => {
  it("keeps contact-only appointments visible with their contact name and link", () => {
    const a = row({ contact_id: "contact-1", deal_sources: { id: "contact-1", name: "Jane Seller", phone: null } });
    expect(appointmentSubject(a)).toBe("Jane Seller");
    expect(appointmentHref(a)).toBe("/contacts/contact-1");
  });
  it("falls back to appointment title and page when no property/contact is linked", () => {
    expect(appointmentSubject(row())).toBe("Seller Meeting");
    expect(appointmentHref(row())).toBe("/appointments");
    expect(appointmentSubject(row({ title: null }))).toBe("Meeting");
  });
  it("prefers a linked property's address and route", () => {
    const a = row({ property_id: "property-1", properties: { id: "property-1", address: "123 Main St", city: null, ghl_contact_id: null } });
    expect(appointmentSubject(a)).toBe("123 Main St");
    expect(appointmentHref(a)).toBe("/properties/property-1");
  });
  it("skips appointments already represented by a unified action source_ref", () => {
    expect(unrepresentedAppointments([row({ id: "linked" }), row({ id: "standalone" })], ["linked"] ).map(a => a.id)).toEqual(["standalone"]);
    expect(unrepresentedAppointments([row({ id: "linked" })], [])).toHaveLength(1);
  });
  it("accepts all four real statuses and contact-only appointments", () => {
    for (const status of ["scheduled", "completed", "cancelled", "no_show"])
      expect(
        appointmentSchema.safeParse({
          ...row(),
          status,
          outcome: "Seller Accepted",
          contact_id: "04000000-0000-4000-8000-000000000001",
        }).success,
      ).toBe(true);
  });
  it("requires outcome notes on completion", () => {
    expect(
      appointmentSchema.safeParse({
        ...row(),
        status: "completed",
        outcome: "",
      }).success,
    ).toBe(false);
  });
  it("rejects invalid durations", () => {
    expect(
      appointmentSchema.safeParse({ ...row(), duration_minutes: 0 }).success,
    ).toBe(false);
  });
  it("limits reminders to 1h and 24h", () => {
    expect(
      appointmentSchema.safeParse({ ...row(), reminder_minutes: 30 }).success,
    ).toBe(false);
    expect(
      appointmentSchema.safeParse({ ...row(), reminder_minutes: 1440 }).success,
    ).toBe(true);
  });
  it("filters cancelled records out of upcoming and into cancelled", () => {
    const a = row({ status: "cancelled" });
    expect(filterAppointments([a], "upcoming", "", "all", now)).toHaveLength(0);
    expect(filterAppointments([a], "cancelled", "", "all", now)).toHaveLength(
      1,
    );
  });
  it("filters today, past, search and type using linked records", () => {
    const a = row({
      deal_sources: { id: "c", name: "Jane Seller", phone: null },
    });
    expect(
      filterAppointments([a], "today", "jane", "meeting", now),
    ).toHaveLength(1);
    expect(
      filterAppointments([a], "today", "jane", "closing", now),
    ).toHaveLength(0);
    expect(
      filterAppointments(
        [row({ scheduled_time: "2026-12-07T10:00:00Z" })],
        "past",
        "",
        "all",
        now,
      ),
    ).toHaveLength(1);
  });
  it("computes real counts and no-show rate excluding cancelled/scheduled", () => {
    expect(
      appointmentStats(
        [
          row(),
          row({ status: "completed" }),
          row({ status: "completed" }),
          row({ status: "no_show" }),
          row({ status: "cancelled" }),
        ],
        now,
      ),
    ).toEqual({ today: 1, week: 1, completed: 2, noShowRate: 33 });
    expect(appointmentStats([], now).noShowRate).toBe(0);
  });
  it("reminds only assigned users, inside the configured window, once", () => {
    const a = row();
    expect(reminderDue(a, a.assigned_to || "", now)).toBe(true);
    expect(reminderDue(a, "another", now)).toBe(false);
    expect(
      reminderDue(
        row({ reminder_sent_at: now.toISOString() }),
        a.assigned_to || "",
        now,
      ),
    ).toBe(false);
    expect(
      reminderDue(
        row({ scheduled_time: "2026-12-08T14:00:00Z" }),
        a.assigned_to || "",
        now,
      ),
    ).toBe(false);
    expect(
      reminderDue(row({ status: "cancelled" }), a.assigned_to || "", now),
    ).toBe(false);
  });
  it("preserves local date/time through editor conversion", () => {
    const iso = "2026-12-08T12:30:00Z";
    expect(new Date(localDateTime(iso)).getTime()).toBe(
      new Date(iso).getTime(),
    );
  });
});
