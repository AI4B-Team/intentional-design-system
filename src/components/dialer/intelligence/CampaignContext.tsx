import * as React from "react";
import { Megaphone, ExternalLink } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useCallQueuesList } from "@/hooks/useCommsData";

/** Shows the most recent active call queue from real data. */
export function CampaignContext() {
  const navigate = useNavigate();
  const { data: queues = [], isLoading } = useCallQueuesList();
  const queue = queues.find((q) => q.status === "active") || queues[0];

  if (isLoading) return <div className="text-xs text-muted-foreground text-center py-3">Loading queues…</div>;
  if (!queue) {
    return (
      <div className="space-y-2 text-center py-2">
        <div className="text-xs text-muted-foreground">No call queues yet</div>
        <button onClick={() => navigate("/dialer/queues")} className="text-[11px] font-medium text-primary hover:underline">Create a Queue</button>
      </div>
    );
  }
  const total = queue.total_contacts ?? 0;
  const done = queue.contacts_completed ?? 0;
  const remaining = queue.contacts_remaining ?? Math.max(0, total - done);
  return (
    <div className="space-y-2.5">
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-warning/10 text-warning border border-warning/20 max-w-full truncate">
        <Megaphone className="h-3 w-3 flex-shrink-0" /> <span className="truncate">{queue.name}</span>
      </span>
      <div className="grid grid-cols-3 gap-2">
        {[["Contacts", total], ["Completed", done], ["Remaining", remaining]].map(([l, v]) => (
          <div key={l as string} className="text-center p-2 rounded-md bg-muted/30">
            <div className="text-[10px] text-muted-foreground">{l}</div>
            <div className="text-sm font-bold text-foreground tabular-nums">{v}</div>
          </div>
        ))}
      </div>
      <button onClick={() => navigate(`/dialer/queues/${queue.id}`)} className="w-full flex items-center justify-center gap-1.5 text-[11px] font-medium text-primary hover:underline">
        View Queue <ExternalLink className="h-3 w-3" />
      </button>
    </div>
  );
}
