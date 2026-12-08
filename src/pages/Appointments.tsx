import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  List,
  Plus,
  Search,
} from "lucide-react";
import {
  addDays,
  addWeeks,
  format,
  isSameDay,
  startOfWeek,
  subWeeks,
} from "date-fns";
import { useAppointments } from "@/hooks/useAppointments";
import { AppointmentEditor } from "@/components/appointments/AppointmentEditor";
import {
  AppointmentList,
  type EditorMode,
} from "@/components/appointments/AppointmentList";
import {
  appointmentStats,
  appointmentTitle,
  filterAppointments,
  label,
  type Appointment,
  type AppointmentView,
} from "@/components/appointments/appointment-helpers";

export default function Appointments() {
  const query = useAppointments();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<AppointmentView>("upcoming");
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");
  const [layout, setLayout] = useState<"week" | "list">("week");
  const [week, setWeek] = useState(() => startOfWeek(new Date()));
  const [editor, setEditor] = useState<{
    appointment?: Appointment;
    mode?: EditorMode;
  } | null>(null);
  const rows = useMemo(() => query.data || [], [query.data]);
  const stats = appointmentStats(rows);
  const filtered = useMemo(
    () => filterAppointments(rows, view, search, type),
    [rows, view, search, type],
  );
  const types = [
    ...new Set(
      rows.map((a) => a.appointment_type).filter((t): t is string => !!t),
    ),
  ];
  const appointmentId = params.get("appointment");
  const openedId = useRef<string | null>(null);
  const requestedAction = params.get("action");
  useEffect(() => {
    if (!appointmentId) {
      openedId.current = null;
      return;
    }
    if (!query.data || openedId.current === appointmentId) return;
    const a = query.data.find((r) => r.id === appointmentId);
    if (a) {
      openedId.current = appointmentId;
      setEditor({
        appointment: a,
        mode: requestedAction === "complete" ? "complete" : "edit",
      });
    }
  }, [appointmentId, query.data, requestedAction]);
  const close = () => {
    setEditor(null);
    if (appointmentId) {
      const next = new URLSearchParams(params);
      next.delete("appointment");
      next.delete("action");
      setParams(next, { replace: true });
    }
  };
  return (
    <AppLayout
      breadcrumbs={[
        { label: "Pipeline", href: "/pipeline" },
        { label: "Appointments" },
      ]}
    >
      <div className="space-y-6 min-w-0">
        <header className="flex flex-wrap justify-between gap-4 items-center">
          <h1 className="text-2xl font-bold">Appointments</h1>
          <Button onClick={() => setEditor({})} disabled={query.isLoading}>
            <Plus className="h-4 w-4" />
            New Appointment
          </Button>
        </header>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { name: "Today", value: stats.today },
            { name: "This Week", value: stats.week },
            { name: "Completed", value: stats.completed },
            { name: "No-Show Rate", value: `${stats.noShowRate}%` },
          ].map((s) => (
            <div key={s.name} className="border-b border-border pb-4">
              <p className="text-2xl font-semibold tabular-nums">
                {query.isLoading || query.isError ? "—" : s.value}
              </p>
              <p className="text-sm text-muted-foreground">{s.name}</p>
            </div>
          ))}
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                "upcoming",
                "today",
                "past",
                "cancelled",
                "all",
              ] as AppointmentView[]
            ).map((v) => (
              <Button
                key={v}
                size="sm"
                variant={view === v ? "default" : "outline"}
                aria-pressed={view === v}
                onClick={() => setView(v)}
              >
                {label(v)}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9"
                aria-label="Search Appointments"
                placeholder="Search appointments…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger
                className="w-44"
                aria-label="Filter Appointment Type"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                {types.map((t) => (
                  <SelectItem key={t} value={t}>
                    {label(t)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant={layout === "week" ? "default" : "outline"}
              size="icon"
              aria-label="Week View"
              title="Week View"
              onClick={() => setLayout("week")}
            >
              <Calendar className="h-4 w-4" />
            </Button>
            <Button
              variant={layout === "list" ? "default" : "outline"}
              size="icon"
              aria-label="List View"
              title="List View"
              onClick={() => setLayout("list")}
            >
              <List className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          In-App Reminders Only · Email/SMS Reminders Need Configuration
        </p>
        {query.isLoading ? (
          <p role="status">Loading Appointments…</p>
        ) : query.isError ? (
          <div role="alert" className="space-y-2">
            <p className="text-destructive">
              Unable To Load Appointments: {query.error.message}
            </p>
            <Button variant="outline" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </div>
        ) : (
          <>
            {layout === "week" && (
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold">Week View</h2>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Previous Week"
                      onClick={() => setWeek(subWeeks(week, 1))}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <span className="text-sm tabular-nums">
                      {format(week, "MMM d")} –{" "}
                      {format(addDays(week, 6), "MMM d, yyyy")}
                    </span>
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Next Week"
                      onClick={() => setWeek(addWeeks(week, 1))}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <div className="grid grid-cols-7 gap-2 min-w-[700px]">
                    {Array.from({ length: 7 }, (_, i) => addDays(week, i)).map(
                      (day) => (
                        <div
                          key={day.toISOString()}
                          className="min-h-[140px] border border-border rounded-lg p-2"
                        >
                          <p className="text-sm font-medium mb-2">
                            {format(day, "EEE d")}
                          </p>
                          {filtered
                            .filter((a) =>
                              isSameDay(new Date(a.scheduled_time), day),
                            )
                            .map((a) => (
                              <Button
                                key={a.id}
                                variant="ghost"
                                className="w-full h-auto text-left whitespace-normal justify-start px-1 py-2 text-xs"
                                onClick={() => setEditor({ appointment: a })}
                              >
                                <span className="min-w-0">
                                  <span className="block tabular-nums">
                                    {format(
                                      new Date(a.scheduled_time),
                                      "h:mm a",
                                    )}
                                  </span>
                                  <span className="block break-words">
                                    {appointmentTitle(a)}
                                  </span>
                                </span>
                              </Button>
                            ))}
                        </div>
                      ),
                    )}
                  </div>
                </div>
              </section>
            )}
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">
                {label(view)} Appointments{" "}
                <span className="text-muted-foreground tabular-nums">
                  ({filtered.length})
                </span>
              </h2>
              {filtered.length ? (
                <AppointmentList
                  rows={filtered}
                  onEdit={(appointment, mode) =>
                    setEditor({ appointment, mode })
                  }
                />
              ) : (
                <div className="py-10 text-center text-muted-foreground">
                  <Calendar className="h-10 w-10 mx-auto mb-3" />
                  <p>No Appointments Match These Filters.</p>
                  <Button
                    className="mt-4"
                    variant="outline"
                    onClick={() => setEditor({})}
                  >
                    Schedule Appointment
                  </Button>
                </div>
              )}
            </section>
          </>
        )}
        {editor && (
          <AppointmentEditor
            {...editor}
            initialProperty={params.get("property") || undefined}
            initialContact={params.get("contact") || undefined}
            onClose={close}
          />
        )}
      </div>
    </AppLayout>
  );
}
