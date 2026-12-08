import * as React from "react";
import { cn } from "@/lib/utils";
import { Phone, PhoneOff, Voicemail, ExternalLink } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { useRecentCalls } from "@/hooks/useCommsData";

const fmtDuration = (s?: number | null) => (s && s > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : null);

function statusIcon(status: string | null, disposition: string | null) {
  const d = (disposition || "").toLowerCase();
  if (d.includes("voicemail")) return { icon: Voicemail, color: "text-warning", ok: false };
  if (status === "completed" || status === "in-progress") return { icon: Phone, color: "text-success", ok: true };
  if (status === "busy" || status === "failed") return { icon: PhoneOff, color: "text-destructive", ok: false };
  return { icon: PhoneOff, color: "text-muted-foreground", ok: false };
}

export function RecentCallLog() {
  const navigate = useNavigate();
  const { data: calls = [], isLoading } = useRecentCalls(5);

  return (
    <div className="space-y-1">
      {isLoading && <div className="text-xs text-muted-foreground text-center py-3">Loading calls…</div>}
      {!isLoading && calls.length === 0 && <div className="text-xs text-muted-foreground text-center py-3">No calls yet</div>}
      {calls.map((call) => {
        const cfg = statusIcon(call.status, call.disposition);
        const Icon = cfg.icon;
        const dur = fmtDuration(call.talk_time_seconds ?? call.duration_seconds);
        return (
          <div key={call.id} className="flex items-center gap-2.5 py-1.5 group">
            <div className={cn("w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0", cfg.ok ? "bg-success/10" : "bg-muted")}>
              <Icon className={cn("h-2.5 w-2.5", cfg.color)} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[11px] font-medium text-foreground truncate">{call.contact_name || call.phone_number}</div>
            </div>
            {dur && <span className="text-[10px] text-muted-foreground tabular-nums">{dur}</span>}
            {call.created_at && <span className="text-[10px] text-muted-foreground/70 tabular-nums flex-shrink-0">{format(new Date(call.created_at), "MMM d, h:mm a")}</span>}
          </div>
        );
      })}
      <button onClick={() => navigate("/dialer/history")} className="w-full mt-1 flex items-center justify-center gap-1.5 text-[11px] font-medium text-primary hover:underline">
        View Call History <ExternalLink className="h-3 w-3" />
      </button>
    </div>
  );
}
