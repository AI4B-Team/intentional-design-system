import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { reminderDue } from "../_shared/esign-processing.ts";
const base = { status: "sent" as const, expires_at: null, reminder_frequency_days: 2, last_reminder_at: null, sent_at: "2026-12-01T00:00:00Z" };
Deno.test("reminders respect the configured day interval and last successful send", () => {
  assertEquals(reminderDue(base, Date.parse("2026-12-02T23:59:59Z")), false);
  assertEquals(reminderDue(base, Date.parse("2026-12-03T00:00:00Z")), true);
  assertEquals(reminderDue({ ...base, last_reminder_at: "2026-12-02T00:00:00Z" }, Date.parse("2026-12-03T00:00:00Z")), false);
});
for (const status of ["completed", "voided", "declined", "expired", "draft"] as const) {
  Deno.test(`reminders stop for ${status} envelopes`, () => assertEquals(reminderDue({ ...base, status }, Date.parse("2026-12-04T00:00:00Z")), false));
}
Deno.test("overdue envelopes get expiry processing instead of reminders", () => {
  assertEquals(reminderDue({ ...base, expires_at: "2026-12-03T00:00:00Z" }, Date.parse("2026-12-03T00:00:00Z")), false);
});
