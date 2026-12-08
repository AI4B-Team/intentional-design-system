import * as React from "react";
import { useEffect, useState } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useScheduleCallback } from "@/hooks/useCommsData";
import type { CallbackRow } from "@/lib/callbacks";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Existing callback to reschedule */
  callback?: CallbackRow;
  /** Prefill for a new callback */
  defaults?: { contactName?: string; phone?: string; propertyId?: string; callId?: string };
}

/** Converts "2:30 PM" or "14:30" to "14:30" for the time input. */
function toInputTime(t: string | null | undefined) {
  if (!t) return "";
  const m = t.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
  if (!m) return "";
  let h = Number(m[1]);
  if (m[3]) { const pm = m[3].toLowerCase() === "pm"; if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}
function toDisplayTime(t: string) {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  const d = new Date(); d.setHours(h, m, 0, 0);
  return format(d, "h:mm a");
}

export function ScheduleCallbackDialog({ open, onOpenChange, callback, defaults }: Props) {
  const schedule = useScheduleCallback();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    setName(callback?.contact_name || defaults?.contactName || "");
    setPhone(callback?.phone_number || defaults?.phone || "");
    setDate(callback?.follow_up_date?.slice(0, 10) || format(new Date(Date.now() + 86400000), "yyyy-MM-dd"));
    setTime(toInputTime(callback?.follow_up_time) || "10:00");
    setNotes(callback?.follow_up_notes || "");
  }, [open, callback, defaults]);

  const isReschedule = !!callback;

  const submit = async () => {
    if (!isReschedule && (!name.trim() || phone.replace(/\D/g, "").length < 7)) {
      toast.error("Enter a contact name and a valid phone number");
      return;
    }
    if (!date) { toast.error("Pick a date"); return; }
    try {
      await schedule.mutateAsync({
        callId: callback?.id || defaults?.callId,
        contactName: name.trim(),
        phone: phone.trim(),
        date,
        time: toDisplayTime(time),
        notes: notes.trim(),
        propertyId: defaults?.propertyId,
      });
      toast.success(isReschedule ? "Callback rescheduled" : "Callback scheduled");
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e?.message || "Couldn't save the callback");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isReschedule ? "Reschedule Callback" : "Schedule Callback"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          {!isReschedule && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="cb-name">Contact Name</Label>
                <Input id="cb-name" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cb-phone">Phone</Label>
                <Input id="cb-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
            </>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cb-date">Date</Label>
              <Input id="cb-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cb-time">Time</Label>
              <Input id="cb-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cb-notes">Notes</Label>
            <Textarea id="cb-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="primary" onClick={submit} disabled={schedule.isPending}>
            {isReschedule ? "Save" : "Schedule"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
