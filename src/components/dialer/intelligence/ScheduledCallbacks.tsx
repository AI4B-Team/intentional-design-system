import * as React from "react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { AlertTriangle, Plus, Check, CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { useCallState } from "@/contexts/CallContext";
import { useScheduledCallbacks, useCompleteCallback } from "@/hooks/useCommsData";
import { groupCallbacks, type CallbackRow } from "@/lib/callbacks";
import { ScheduleCallbackDialog } from "./ScheduleCallbackDialog";

export function ScheduledCallbacks({ compact = false }: { compact?: boolean }) {
  const callState = useCallState();
  const { data: rows = [], isLoading, error } = useScheduledCallbacks();
  const complete = useCompleteCallback();
  const [dialog, setDialog] = useState<{ open: boolean; callback?: CallbackRow }>({ open: false });
  const groups = groupCallbacks(rows);

  const toContact = (cb: CallbackRow) => ({
    id: cb.id, name: cb.contact_name || cb.phone_number, phone: cb.phone_number, propertyId: cb.property_id || undefined,
  });

  const handleAddAllToQueue = () => {
    const due = [...groups.overdue, ...groups.today];
    if (due.length === 0) return;
    callState.setDialerQueue(due.map(toContact));
    toast.success(`${due.length} callback${due.length === 1 ? "" : "s"} loaded into the dialing list`);
  };

  const handleDone = async (cb: CallbackRow) => {
    try {
      await complete.mutateAsync(cb.id);
      toast.success("Callback marked done");
    } catch (e: any) {
      toast.error(e?.message || "Couldn't update the callback");
    }
  };

  const renderCallback = (cb: CallbackRow, overdue = false) => (
    <div key={cb.id} className={cn("flex items-center gap-2.5 py-2 group", overdue && "text-destructive")}>
      <div className="flex-1 min-w-0">
        <div className="text-xs font-medium text-foreground truncate">{cb.contact_name || cb.phone_number}</div>
        <div className="text-[10px] text-muted-foreground truncate">{cb.follow_up_notes || "Callback"}</div>
        {!compact && cb.disposition && (
          <div className="text-[10px] text-muted-foreground/70 truncate">Last: {cb.disposition}</div>
        )}
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0">
        <span className={cn("text-[10px] tabular-nums", overdue ? "text-destructive font-semibold" : "text-muted-foreground")}>
          {overdue && <AlertTriangle className="h-2.5 w-2.5 inline mr-0.5" />}
          {overdue && cb.follow_up_date ? format(new Date(cb.follow_up_date + "T00:00:00"), "MMM d") + " " : ""}
          {cb.follow_up_time || ""}
        </span>
        <button onClick={() => callState.startCall(toContact(cb), "quick")} className="opacity-0 group-hover:opacity-100 focus:opacity-100 px-2 py-1 rounded border border-border text-[10px] font-medium text-primary hover:bg-primary/5 transition-all">Call</button>
        <button aria-label="Reschedule callback" title="Reschedule" onClick={() => setDialog({ open: true, callback: cb })} className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded border border-border text-muted-foreground hover:text-foreground transition-all"><CalendarClock className="h-3 w-3" /></button>
        <button aria-label="Mark callback done" title="Mark done" onClick={() => handleDone(cb)} disabled={complete.isPending} className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded border border-border text-success hover:bg-success/5 transition-all"><Check className="h-3 w-3" /></button>
      </div>
    </div>
  );

  const section = (label: string, items: CallbackRow[], overdue = false) =>
    items.length > 0 && (
      <div>
        <div className={cn("text-[10px] font-semibold tracking-wider uppercase mb-1 flex items-center gap-1", overdue ? "text-destructive" : "text-muted-foreground")}>
          {overdue && <AlertTriangle className="h-2.5 w-2.5" />} {label}
        </div>
        {items.map((cb) => renderCallback(cb, overdue))}
      </div>
    );

  const scheduleButton = (
    <button onClick={() => setDialog({ open: true })} className="w-full mt-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-dashed border-border text-[11px] font-medium text-muted-foreground hover:text-primary hover:border-primary/30 transition-colors">
      <Plus className="h-3 w-3" /> Schedule Callback
    </button>
  );

  const dialogEl = (
    <ScheduleCallbackDialog open={dialog.open} callback={dialog.callback} onOpenChange={(open) => setDialog((d) => ({ ...d, open }))} />
  );

  if (isLoading) return <div className="text-xs text-muted-foreground text-center py-3">Loading callbacks…</div>;
  if (error) return <div className="text-xs text-destructive text-center py-3">Couldn't load callbacks</div>;

  if (rows.length === 0) {
    return (
      <div className="space-y-1">
        <div className="text-xs text-muted-foreground text-center py-3">No callbacks scheduled</div>
        {scheduleButton}
        {dialogEl}
      </div>
    );
  }

  const dueCount = groups.overdue.length + groups.today.length;
  return (
    <div className="space-y-2">
      {section("Overdue", groups.overdue, true)}
      {section("Today", groups.today)}
      {!compact && section("Tomorrow", groups.tomorrow)}
      {!compact && section("Later", groups.later)}
      {compact && groups.tomorrow.length + groups.later.length > 0 && (
        <div className="text-[10px] text-muted-foreground">{groups.tomorrow.length + groups.later.length} upcoming</div>
      )}
      {dueCount > 0 && (
        <button onClick={handleAddAllToQueue} className="w-full mt-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-dashed border-border text-[11px] font-medium text-muted-foreground hover:text-primary hover:border-primary/30 transition-colors">
          <Plus className="h-3 w-3" /> Add Due Callbacks to Dialing List
        </button>
      )}
      {scheduleButton}
      {dialogEl}
    </div>
  );
}
