import { endOfWeek, isSameDay, startOfWeek } from "date-fns";
import { z } from "zod";
import type { Tables } from "@/integrations/supabase/types";

export type Appointment = Tables<"appointments"> & {
  properties: {
    id: string;
    address: string;
    city: string | null;
    ghl_contact_id: string | null;
  } | null;
  deal_sources: { id: string; name: string; phone: string | null } | null;
};
export const appointmentTypes = [
  "walkthrough",
  "meeting",
  "contractor",
  "closing",
  "showing",
  "inspection",
  "call",
  "video",
  "in_person",
  "signing",
];
export const appointmentSchema = z
  .object({
    title: z.string().trim().min(1, "Enter a title").max(200),
    scheduled_time: z.string().datetime({ offset: true }),
    appointment_type: z.string().trim().min(1).max(80),
    duration_minutes: z.number().int().min(1).max(1440),
    property_id: z.string().uuid().nullable(),
    contact_id: z.string().uuid().nullable(),
    assigned_to: z.string().uuid().nullable(),
    notes: z.string().max(10000).nullable(),
    outcome: z.string().max(10000).nullable(),
    status: z.enum(["scheduled", "completed", "cancelled", "no_show"]),
    reminder_minutes: z.union([z.literal(60), z.literal(1440)]).nullable(),
  })
  .refine((v) => v.status !== "completed" || !!v.outcome?.trim(), {
    message: "Enter outcome notes to complete the appointment",
    path: ["outcome"],
  });
export type AppointmentInput = z.infer<typeof appointmentSchema>;
export type AppointmentView =
  "upcoming" | "today" | "past" | "cancelled" | "all";
export function label(value: string | null) {
  return (value || "Appointment")
    .split("_")
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(" ");
}
export function appointmentTitle(a: Appointment) {
  return (
    a.title ||
    `${label(a.appointment_type)}${a.properties ? ` — ${a.properties.address}` : ""}`
  );
}
export function filterAppointments(
  rows: Appointment[],
  view: AppointmentView,
  search: string,
  type: string,
  now = new Date(),
) {
  const term = search.trim().toLowerCase();
  return rows
    .filter((a) => {
      const date = new Date(a.scheduled_time);
      const inView =
        view === "all" ||
        (view === "cancelled"
          ? a.status === "cancelled"
          : view === "today"
            ? a.status !== "cancelled" && isSameDay(date, now)
            : view === "upcoming"
              ? a.status === "scheduled" && date >= now
              : a.status !== "cancelled" &&
                (date < now ||
                  a.status === "completed" ||
                  a.status === "no_show"));
      return (
        inView &&
        (type === "all" || a.appointment_type === type) &&
        [
          appointmentTitle(a),
          a.properties?.address,
          a.properties?.city,
          a.deal_sources?.name,
          a.notes,
          a.outcome,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(term)
      );
    })
    .sort(
      (a, b) =>
        new Date(a.scheduled_time).getTime() -
        new Date(b.scheduled_time).getTime(),
    );
}
export function appointmentStats(rows: Appointment[], now = new Date()) {
  const completed = rows.filter((a) => a.status === "completed").length;
  const noShows = rows.filter((a) => a.status === "no_show").length;
  const resolved = completed + noShows;
  return {
    today: rows.filter(
      (a) =>
        a.status === "scheduled" && isSameDay(new Date(a.scheduled_time), now),
    ).length,
    week: rows.filter(
      (a) =>
        a.status === "scheduled" &&
        new Date(a.scheduled_time) >= startOfWeek(now) &&
        new Date(a.scheduled_time) <= endOfWeek(now),
    ).length,
    completed,
    noShowRate: resolved ? Math.round((noShows / resolved) * 100) : 0,
  };
}
export function reminderDue(a: Appointment, userId: string, now = new Date()) {
  const minutes =
    (new Date(a.scheduled_time).getTime() - now.getTime()) / 60000;
  return (
    a.status === "scheduled" &&
    !!a.reminder_minutes &&
    !a.reminder_sent_at &&
    (a.assigned_to || a.created_by) === userId &&
    minutes > 0 &&
    minutes <= a.reminder_minutes
  );
}
export function localDateTime(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// Partial joined rows from dashboard readers can omit either relationship.
interface AppointmentLinks {
  title?: string | null;
  appointment_type?: string | null;
  property_id?: string | null;
  contact_id?: string | null;
  properties?: { address: string } | null;
  deal_sources?: { name: string } | null;
}
export function appointmentSubject(a: AppointmentLinks) {
  return a.properties?.address || a.deal_sources?.name || a.title || label(a.appointment_type);
}
export function appointmentHref(a: AppointmentLinks) {
  return a.property_id ? `/properties/${a.property_id}` : a.contact_id ? `/contacts/${a.contact_id}` : "/appointments";
}
export function unrepresentedAppointments<T extends { id: string }>(rows: T[], sourceRefs: Iterable<string>) {
  const refs = new Set(sourceRefs);
  return rows.filter(a => !refs.has(a.id));
}
