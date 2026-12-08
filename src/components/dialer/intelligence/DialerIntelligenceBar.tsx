import * as React from "react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Phone, MessageSquare, Clock, TrendingUp, ChevronDown, BarChart3 } from "lucide-react";
import { DialerStatsDrawer } from "./DialerStatsDrawer";
import { useTodayCalls } from "@/hooks/useCommsData";
import { computeCallStats } from "@/lib/call-stats";

export function DialerIntelligenceBar() {
  const { data: rows = [] } = useTodayCalls();
  const s = computeCallStats(rows);
  const callsToday = s.calls, connectRate = s.connectRate, avgTalkTime = s.avgTalkSeconds, appointments = s.appointments;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const stats = [
    { icon: Phone, label: "Calls", value: callsToday.toString(), color: "text-primary" },
    { icon: MessageSquare, label: "Connect", value: `${connectRate}%`, color: "text-success" },
    { icon: Clock, label: "Avg Talk", value: formatTime(avgTalkTime), color: "text-info" },
    { icon: TrendingUp, label: "Appts", value: appointments.toString(), color: "text-warning" },
  ];

  return (
    <>
      <button
        onClick={() => setDrawerOpen(true)}
        className={cn(
          "w-full flex items-center justify-between px-4 py-2.5 rounded-lg border transition-all group",
          "bg-muted/30 border-border hover:border-primary/30 hover:bg-muted/50"
        )}
      >
        <div className="flex items-center gap-5">
          {stats.map((stat) => (
            <div key={stat.label} className="flex items-center gap-1.5">
              <stat.icon className={cn("h-3.5 w-3.5", stat.color)} />
              <span className="text-xs text-muted-foreground">{stat.label}</span>
              <span className="text-sm font-bold text-foreground tabular-nums">{stat.value}</span>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-1.5 text-muted-foreground group-hover:text-primary transition-colors">
          <BarChart3 className="h-3.5 w-3.5" />
          <span className="text-[11px] font-medium">Stats</span>
        </div>
      </button>

      <DialerStatsDrawer open={drawerOpen} onOpenChange={setDrawerOpen} />
    </>
  );
}
