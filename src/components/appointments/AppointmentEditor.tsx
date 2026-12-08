import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Search, ChevronsUpDown, X } from "lucide-react";
import {
  useAppointmentPicker,
  useAppointmentMembers,
  useSaveAppointment,
} from "@/hooks/useAppointments";
import {
  appointmentTypes,
  appointmentSchema,
  label,
  appointmentTitle,
  localDateTime,
  type Appointment,
  type AppointmentInput,
} from "./appointment-helpers";
import { toast } from "sonner";

function RecordPicker({
  kind,
  value,
  name,
  onChange,
}: {
  kind: "properties" | "deal_sources";
  value: string | null;
  name?: string;
  onChange: (id: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const query = useAppointmentPicker(kind, search);
  const field = kind === "properties" ? "Property" : "Contact";
  return (
    <div className="space-y-2">
      <Label>{field}</Label>
      <div className="flex gap-1 min-w-0">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              role="combobox"
              aria-label={`Select ${field}`}
              aria-expanded={open}
              className="flex-1 min-w-0 justify-between"
            >
              <span className="truncate">
                {value
                  ? name ||
                    query.data?.find((r) => r.id === value)?.name ||
                    "Linked Record"
                  : `Select ${field}`}
              </span>
              <ChevronsUpDown className="h-4 w-4 shrink-0" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-80 max-w-[90vw] p-2" align="start">
            <Input
              aria-label={`Search ${field}`}
              placeholder={`Search ${field.toLowerCase()}...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="max-h-48 overflow-y-auto mt-2">
              {query.isLoading ? (
                <p>Loading…</p>
              ) : query.isError ? (
                <p role="alert">{query.error.message}</p>
              ) : query.data?.length ? (
                query.data.map((r) => (
                  <Button
                    key={r.id}
                    variant="ghost"
                    className="w-full justify-start whitespace-normal text-left"
                    onClick={() => {
                      onChange(r.id);
                      setOpen(false);
                    }}
                  >
                    {r.name}
                  </Button>
                ))
              ) : (
                <p className="p-2 text-muted-foreground">No Matches</p>
              )}
            </div>
          </PopoverContent>
        </Popover>
        {value && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Clear ${field}`}
            onClick={() => onChange(null)}
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
}

export function AppointmentEditor({
  appointment,
  initialProperty,
  initialContact,
  mode = "edit",
  onClose,
}: {
  appointment?: Appointment;
  initialProperty?: string;
  initialContact?: string;
  mode?: "edit" | "reschedule" | "complete" | "cancel" | "no_show";
  onClose: () => void;
}) {
  const { user } = useAuth();
  const save = useSaveAppointment();
  const members = useAppointmentMembers();
  const [values, setValues] = useState<AppointmentInput>(() => ({
    title: appointment ? appointmentTitle(appointment) : "",
    scheduled_time:
      appointment?.scheduled_time ||
      new Date(Date.now() + 3600000).toISOString(),
    appointment_type: appointment?.appointment_type || "walkthrough",
    duration_minutes: appointment?.duration_minutes || 30,
    property_id: appointment?.property_id || initialProperty || null,
    contact_id: appointment?.contact_id || initialContact || null,
    assigned_to: appointment?.assigned_to || user?.id || null,
    notes: appointment?.notes || "",
    outcome: appointment?.outcome || "",
    status:
      mode === "complete"
        ? "completed"
        : mode === "cancel"
          ? "cancelled"
          : mode === "no_show"
            ? "no_show"
            : mode === "reschedule"
              ? "scheduled"
              : (appointment?.status as AppointmentInput["status"]) ||
                "scheduled",
    reminder_minutes:
      appointment?.reminder_minutes === 60
        ? 60
        : appointment?.reminder_minutes === 1440
          ? 1440
          : null,
  }));
  const [date, setDate] = useState(localDateTime(values.scheduled_time));
  const [error, setError] = useState("");
  const set = <K extends keyof AppointmentInput>(
    key: K,
    value: AppointmentInput[K],
  ) => setValues((v) => ({ ...v, [key]: value }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const parsedDate = new Date(date);
    if (!Number.isFinite(parsedDate.getTime())) {
      setError("Enter a valid date and time");
      return;
    }
    const parsed = appointmentSchema.safeParse({
      ...values,
      scheduled_time: parsedDate.toISOString(),
    });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message || "Check the appointment fields",
      );
      return;
    }
    try {
      await save.mutateAsync({ id: appointment?.id, values: parsed.data });
      toast.success(
        appointment ? "Appointment Updated" : "Appointment Created",
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save appointment",
      );
    }
  };
  const types = [...new Set([...appointmentTypes, values.appointment_type])];
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) onClose();
      }}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {appointment
              ? mode === "reschedule"
                ? "Reschedule Appointment"
                : mode === "complete"
                  ? "Complete Appointment"
                  : "Edit Appointment"
              : "New Appointment"}
          </DialogTitle>
          <DialogDescription>
            Times are shown in your local time zone.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="appointment-title">Title</Label>
            <Input
              id="appointment-title"
              value={values.title}
              onChange={(e) => set("title", e.target.value)}
              required
              maxLength={200}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="appointment-time">Date & Time</Label>
              <Input
                id="appointment-time"
                type="datetime-local"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="appointment-duration">Duration (Minutes)</Label>
              <Input
                id="appointment-duration"
                type="number"
                min={1}
                max={1440}
                value={values.duration_minutes}
                onChange={(e) =>
                  set("duration_minutes", Number(e.target.value))
                }
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Type</Label>
              <Select
                value={values.appointment_type}
                onValueChange={(v) => set("appointment_type", v)}
              >
                <SelectTrigger aria-label="Appointment Type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {types.map((t) => (
                    <SelectItem key={t} value={t}>
                      {label(t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Status</Label>
              <Select
                value={values.status}
                onValueChange={(v) =>
                  set("status", v as AppointmentInput["status"])
                }
              >
                <SelectTrigger aria-label="Appointment Status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["scheduled", "completed", "cancelled", "no_show"].map(
                    (t) => (
                      <SelectItem key={t} value={t}>
                        {label(t)}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>
          </div>
          <RecordPicker
            kind="properties"
            value={values.property_id}
            name={
              values.property_id === appointment?.property_id
                ? appointment?.properties?.address
                : undefined
            }
            onChange={(v) => set("property_id", v)}
          />
          <RecordPicker
            kind="deal_sources"
            value={values.contact_id}
            name={
              values.contact_id === appointment?.contact_id
                ? appointment?.deal_sources?.name
                : undefined
            }
            onChange={(v) => set("contact_id", v)}
          />
          <div className="space-y-2">
            <Label>Assigned To</Label>
            <Select
              value={values.assigned_to || "unassigned"}
              onValueChange={(v) =>
                set("assigned_to", v === "unassigned" ? null : v)
              }
            >
              <SelectTrigger aria-label="Assigned To">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="unassigned">Unassigned</SelectItem>
                {members.data?.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {members.isError && (
              <p role="alert" className="text-destructive">
                Unable to load team members
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="appointment-notes">Notes</Label>
            <Textarea
              id="appointment-notes"
              value={values.notes || ""}
              onChange={(e) => set("notes", e.target.value)}
              maxLength={10000}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="appointment-outcome">
              Outcome Notes{values.status === "completed" ? " (Required)" : ""}
            </Label>
            <Textarea
              id="appointment-outcome"
              value={values.outcome || ""}
              onChange={(e) => set("outcome", e.target.value)}
              required={values.status === "completed"}
              maxLength={10000}
            />
          </div>
          <div className="space-y-2">
            <Label>In-App Reminder</Label>
            <Select
              value={String(values.reminder_minutes || "none")}
              onValueChange={(v) =>
                set(
                  "reminder_minutes",
                  v === "none" ? null : v === "60" ? 60 : 1440,
                )
              }
            >
              <SelectTrigger aria-label="In-App Reminder">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                <SelectItem value="60">1 Hour Before</SelectItem>
                <SelectItem value="1440">24 Hours Before</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Email/SMS reminders need configuration. In-app reminders appear
              while Appointments, Calendar, or linked records are open.
            </p>
          </div>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              type="button"
              disabled={save.isPending}
              onClick={onClose}
            >
              Close
            </Button>
            <Button type="submit" loading={save.isPending}>
              Save Appointment
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
