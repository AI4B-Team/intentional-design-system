import { Phone, Users, MessageSquare, Clock, Calendar } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { formatSeconds, type CallStats } from "@/lib/call-stats";

export interface TodayStat {
  label: string;
  value: string;
  icon: LucideIcon;
  color: string;
  bgColor: string;
}

export function buildTodayStats(s: CallStats): TodayStat[] {
  return [
    { label: "Calls Made", value: String(s.calls), icon: Phone, color: "text-primary", bgColor: "bg-primary/10" },
    { label: "Contacts Reached", value: String(s.connected), icon: Users, color: "text-success", bgColor: "bg-success/10" },
    { label: "Connect Rate", value: `${s.connectRate}%`, icon: MessageSquare, color: "text-info", bgColor: "bg-info/10" },
    { label: "Total Talk Time", value: formatSeconds(s.totalTalkSeconds), icon: Clock, color: "text-accent-foreground", bgColor: "bg-accent/30" },
    { label: "Avg Talk Time", value: formatSeconds(s.avgTalkSeconds), icon: Clock, color: "text-warning", bgColor: "bg-warning/10" },
    { label: "Appointments Set", value: String(s.appointments), icon: Calendar, color: "text-success", bgColor: "bg-success/10" },
  ];
}
