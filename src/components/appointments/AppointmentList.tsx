import { useGHLConnection } from "@/hooks/useGHLIntegration";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Calendar,
  Clock,
  Pencil,
  CalendarClock,
  Check,
  X,
  UserX,
  Bell,
  RefreshCw,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { format } from "date-fns";
import {
  appointmentTitle,
  label,
  type Appointment,
} from "./appointment-helpers";
import { supabase } from "@/integrations/supabase/client";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { toast } from "sonner";
import { useState } from "react";

export type EditorMode =
  "edit" | "reschedule" | "complete" | "cancel" | "no_show";
export function AppointmentList({
  rows,
  onEdit,
}: {
  rows: Appointment[];
  onEdit: (a: Appointment, mode: EditorMode) => void;
}) {
  return (
    <div className="space-y-3">
      {rows.map((a) => (
        <AppointmentRow key={a.id} appointment={a} onEdit={onEdit} />
      ))}
    </div>
  );
}
function AppointmentRow({
  appointment: a,
  onEdit,
}: {
  appointment: Appointment;
  onEdit: (a: Appointment, m: EditorMode) => void;
}) {
  const { data: ghl } = useGHLConnection();
  const connected = ghl?.is_active && ghl.has_token;
  const [syncing, setSyncing] = useState(false);
  const sync = async () => {
    setSyncing(true);
    try {
      const { data, error } = await supabase.functions.invoke("ghl-sync", {
        body: {
          action: "sync_appointment",
          appointment_id: a.id,
          organization_id: a.organization_id,
        },
      });
      if (error)
        throw new Error(
          error instanceof FunctionsHttpError
            ? await error.context.text()
            : error.message,
        );
      if (!data?.success)
        throw new Error(data?.error || "GHL sync did not confirm success");
      toast.success("Appointment Synced To GHL");
    } catch (e) {
      toast.error("GHL Sync Failed", {
        description: e instanceof Error ? e.message : "Please retry",
      });
    } finally {
      setSyncing(false);
    }
  };
  return (
    <article
      className="border border-border rounded-lg bg-card p-4 flex flex-col lg:flex-row gap-4"
      aria-label={appointmentTitle(a)}
    >
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold break-words">{appointmentTitle(a)}</h3>
          <Badge
            variant="secondary"
            className={
              a.status === "completed"
                ? "text-success"
                : a.status === "no_show"
                  ? "text-destructive"
                  : a.status === "cancelled"
                    ? "text-muted-foreground"
                    : "text-primary"
            }
          >
            {label(a.status)}
          </Badge>
          <Badge variant="outline">{label(a.appointment_type)}</Badge>
        </div>
        <p className="text-sm text-muted-foreground flex flex-wrap gap-3 tabular-nums">
          <span className="flex gap-1 items-center">
            <Calendar className="h-4 w-4" />
            {format(new Date(a.scheduled_time), "EEE, MMM d, yyyy · h:mm a")}
          </span>
          <span className="flex gap-1 items-center">
            <Clock className="h-4 w-4" />
            {a.duration_minutes || 30} Min
          </span>
        </p>
        <div className="flex flex-wrap gap-3 text-sm">
          {a.property_id && (
            <Link
              className="text-primary underline"
              to={`/properties/${a.property_id}`}
            >
              {a.properties?.address || "View Property"}
            </Link>
          )}
          {a.contact_id && (
            <Link
              className="text-primary underline"
              to={`/contacts/${a.contact_id}`}
            >
              {a.deal_sources?.name || "View Contact"}
            </Link>
          )}
        </div>
        {a.notes && (
          <p className="text-sm text-muted-foreground whitespace-pre-wrap break-words">
            {a.notes}
          </p>
        )}
        {a.outcome && (
          <p className="text-sm whitespace-pre-wrap break-words">
            <strong>Outcome: </strong>
            {a.outcome}
          </p>
        )}
        {a.reminder_minutes && a.status === "scheduled" && (
          <p className="text-xs flex gap-1 items-center text-muted-foreground">
            <Bell className="h-3 w-3" />
            {a.reminder_sent_at
              ? "In-App Reminder Recorded"
              : `${a.reminder_minutes === 60 ? "1 Hour" : "24 Hours"} In-App Reminder`}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-1 items-start shrink-0">
        {(
          [
            { mode: "edit", name: "Edit", icon: Pencil },
            ...(a.status === "scheduled"
              ? [
                  {
                    mode: "reschedule",
                    name: "Reschedule",
                    icon: CalendarClock,
                  },
                  { mode: "complete", name: "Mark Complete", icon: Check },
                  { mode: "no_show", name: "No Show", icon: UserX },
                  { mode: "cancel", name: "Cancel Appointment", icon: X },
                ]
              : []),
          ] as const
        ).map((action) => (
          <Tooltip key={action.mode}>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                aria-label={action.name}
                onClick={() => onEdit(a, action.mode as EditorMode)}
              >
                <action.icon className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{action.name}</TooltipContent>
          </Tooltip>
        ))}
        {!connected ? <Button variant="outline" size="sm" asChild><Link to="/settings/integrations">Connect GHL</Link></Button> : a.properties?.ghl_contact_id && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                aria-label="Sync To GHL"
                disabled={syncing}
                onClick={() => void sync()}
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Sync To GHL</TooltipContent>
          </Tooltip>
        )}
      </div>
    </article>
  );
}
