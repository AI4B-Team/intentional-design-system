import { useState } from "react";
import { useAppointments } from "@/hooks/useAppointments";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { AppointmentEditor } from "./AppointmentEditor";
import { AppointmentList, type EditorMode } from "./AppointmentList";
import type { Appointment } from "./appointment-helpers";

export function LinkedAppointments({
  propertyId,
  contactId,
  all = false,
}: {
  propertyId?: string;
  contactId?: string;
  all?: boolean;
}) {
  const query = useAppointments();
  const [editor, setEditor] = useState<{
    appointment?: Appointment;
    mode?: EditorMode;
  } | null>(null);
  const rows = (query.data || []).filter(
    (a) =>
      (!propertyId || a.property_id === propertyId) &&
      (!contactId || a.contact_id === contactId) &&
      (all ||
        (a.status === "scheduled" && new Date(a.scheduled_time) >= new Date())),
  );
  return (
    <section className="space-y-4 py-4">
      <div className="flex justify-between gap-2">
        <h3 className="font-semibold">
          {all ? "Appointments" : "Upcoming Appointments"}
        </h3>
        <Button size="sm" onClick={() => setEditor({})}>
          <Plus className="h-4 w-4" />
          Schedule Appointment
        </Button>
      </div>
      {query.isLoading ? (
        <p>Loading Appointments…</p>
      ) : query.isError ? (
        <div role="alert">
          <p className="text-destructive">{query.error.message}</p>
          <Button variant="outline" onClick={() => void query.refetch()}>
            Retry
          </Button>
        </div>
      ) : rows.length ? (
        <AppointmentList
          rows={rows}
          onEdit={(appointment, mode) => setEditor({ appointment, mode })}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          No {all ? "" : "upcoming "}appointments.
        </p>
      )}
      {editor && (
        <AppointmentEditor
          {...editor}
          initialProperty={propertyId}
          initialContact={contactId}
          onClose={() => setEditor(null)}
        />
      )}
    </section>
  );
}
