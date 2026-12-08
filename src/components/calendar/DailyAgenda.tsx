import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { isToday } from "date-fns";
import {
  Flame,
  Phone,
  CalendarIcon,
  AlertTriangle,
  Sparkles,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Zap,
  CheckCircle,
  Users,
  Clock,
  Target,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import type { CalendarEvent } from "./types";
import { PrepWithAIDialog } from "./PrepWithAIDialog";

function navigateToEvent(navigate: ReturnType<typeof useNavigate>, event: CalendarEvent) {
  if (event.meta?.appointment) {
    navigate(`/appointments?appointment=${event.id}`);
    return;
  }
  if (event.type === "followup" || event.isOverdue) {
    const params = new URLSearchParams();
    if (event.contactName) params.set("contact", event.contactName);
    if (event.propertyId) params.set("property", event.propertyId);
    params.set("filter", "needs_action");
    params.set("channel", "calls");
    navigate(`/communications?${params.toString()}`);
  } else if (event.type === "appointment") {
    if (event.propertyId) {
      navigate(`/communications?property=${event.propertyId}&channel=calls`);
    } else {
      navigate("/communications");
    }
  } else if (event.type === "offer_deadline" || event.type === "closing" || event.type === "inspection") {
    if (event.propertyId) {
      navigate(`/properties/${event.propertyId}`);
    }
  }
}

// ─── Priority Focus Section ────────────────────────────────
function PriorityFocus({ overdueCount, deadlineCount, hardDeadlineToday }: { overdueCount: number; deadlineCount: number; hardDeadlineToday: boolean }) {
  const hasUrgency = overdueCount > 0 || deadlineCount > 0;

  if (!hasUrgency) {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
        <div className="flex items-center gap-1.5">
          <CheckCircle className="h-3.5 w-3.5 text-emerald-600" />
          <span className="text-xs font-bold text-emerald-800">No critical risks detected</span>
        </div>
        <p className="text-[11px] text-emerald-700 mt-1">Focus on pipeline growth.</p>
      </div>
    );
  }

  // Red only for hard deadlines today, amber/orange for general risk
  const isHardDeadline = hardDeadlineToday;

  return (
    <div className={cn(
      "rounded-lg border p-3",
      isHardDeadline
        ? "border-red-200 bg-red-50"
        : "border-amber-200 bg-amber-50",
    )}>
      <div className="flex items-center gap-1.5 mb-2">
        <Flame className={cn("h-3.5 w-3.5", isHardDeadline ? "text-red-600" : "text-amber-600")} />
        <span className={cn("text-xs font-bold", isHardDeadline ? "text-red-800" : "text-amber-800")}>Priority Focus</span>
      </div>
      <div className="space-y-1">
        {overdueCount > 0 && (
          <p className={cn("text-[11px]", isHardDeadline ? "text-red-700" : "text-amber-700")}>
            {overdueCount} overdue follow-up{overdueCount !== 1 ? "s" : ""} risking deal decay
          </p>
        )}
        {deadlineCount > 0 && (
          <p className={cn("text-[11px]", isHardDeadline ? "text-red-700" : "text-amber-700")}>
            {deadlineCount} contract deadline{deadlineCount !== 1 ? "s" : ""} in 24 hours
          </p>
        )}
        <p className={cn("text-[11px] opacity-70", isHardDeadline ? "text-red-600" : "text-amber-600")}>
          Best call window: 10:00–12:00 PM
        </p>
      </div>
    </div>
  );
}

// ─── Calls Section ─────────────────────────────────────────
function CallsSection({ calls, navigate }: { calls: CalendarEvent[]; navigate: ReturnType<typeof useNavigate> }) {
  if (calls.length === 0) return null;

  return (
    <div className="rounded-lg border border-border p-3">
      <div className="flex items-center gap-1.5 mb-2">
        <Phone className="h-3.5 w-3.5 text-emerald-600" />
        <span className="text-xs font-semibold text-foreground">Calls To Make ({calls.length})</span>
      </div>
      <div className="space-y-1.5">
        {calls.slice(0, 4).map((evt) => (
          <button
            key={evt.id}
            onClick={() => navigateToEvent(navigate, evt)}
            className="w-full text-left flex items-center gap-2 rounded px-2 py-1.5 hover:bg-muted/50 transition-colors group"
          >
            <div className={cn(
              "w-1.5 h-1.5 rounded-full shrink-0",
              evt.isOverdue ? "bg-destructive" : "bg-muted-foreground/40",
            )} />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-medium text-foreground truncate">
                {evt.contactName || evt.propertyAddress || evt.title.replace("Follow up: ", "").replace("Overdue: ", "")}
              </p>
              <p className="text-[10px] text-muted-foreground">
                {evt.isOverdue ? <span className="text-destructive font-medium">Overdue</span> : "Scheduled"}{evt.lastContactDays ? ` · ${evt.lastContactDays}d since contact` : ""}
              </p>
            </div>
            <ArrowRight className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
          </button>
        ))}
      </div>
      <Button
        size="sm"
        variant="default"
        className="w-full mt-2 text-xs h-8"
        onClick={() => navigate("/communications?channel=calls&filter=needs_action")}
      >
        <Phone className="h-3 w-3 mr-1.5" />
        Start Dialing
        <span className="text-[9px] font-normal opacity-70 ml-1">(Hybrid)</span>
      </Button>
    </div>
  );
}

// ─── Appointments Section ──────────────────────────────────
function AppointmentsSection({ appointments, navigate }: { appointments: CalendarEvent[]; navigate: ReturnType<typeof useNavigate> }) {
  const [prepOpen, setPrepOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState<CalendarEvent | null>(null);

  if (appointments.length === 0) return null;

  const handlePrepWithAI = () => {
    const target = appointments[0];
    setSelectedAppointment(target);
    setPrepOpen(true);
  };

  return (
    <>
      <div className="rounded-lg border border-border p-3">
        <div className="flex items-center gap-1.5 mb-2">
          <CalendarIcon className="h-3.5 w-3.5 text-primary" />
          <span className="text-xs font-semibold text-foreground">Appointments ({appointments.length})</span>
        </div>
        <div className="space-y-1.5">
          {appointments.slice(0, 4).map((evt) => (
            <button
              key={evt.id}
              onClick={() => navigateToEvent(navigate, evt)}
              className="w-full text-left flex items-center gap-2 rounded px-2 py-1.5 hover:bg-muted/50 transition-colors group"
            >
              <div className="w-1.5 h-1.5 rounded-full shrink-0 bg-primary" />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-medium text-foreground truncate">{evt.title.split(" - ")[0]}</p>
                <p className="text-[10px] text-muted-foreground">{evt.time} · {evt.propertyAddress}</p>
              </div>
              <ArrowRight className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
            </button>
          ))}
        </div>
        <Button
          size="sm"
          variant="secondary"
          className="w-full mt-2 text-xs h-8"
          onClick={handlePrepWithAI}
        >
          <Sparkles className="h-3 w-3 mr-1.5" />
          Prep with AI
        </Button>
      </div>

      {selectedAppointment && (
        <PrepWithAIDialog
          open={prepOpen}
          onOpenChange={setPrepOpen}
          appointment={selectedAppointment}
        />
      )}
    </>
  );
}

// ─── Deal Watch Section ────────────────────────────────────
function DealWatchSection({ deals, navigate }: { deals: CalendarEvent[]; navigate: ReturnType<typeof useNavigate> }) {
  if (deals.length === 0) return null;

  return (
    <div className="rounded-lg border border-border p-3">
      <div className="flex items-center gap-1.5 mb-2">
        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
        <span className="text-xs font-semibold text-foreground">Deal Watch ({deals.length})</span>
      </div>
      <div className="space-y-1.5">
        {deals.slice(0, 4).map((evt) => (
          <button
            key={evt.id}
            onClick={() => navigateToEvent(navigate, evt)}
            className="w-full text-left flex items-center gap-2 rounded px-2 py-1.5 hover:bg-muted/50 transition-colors group"
          >
            <div className={cn(
              "w-1.5 h-1.5 rounded-full shrink-0",
              evt.type === "closing" ? "bg-emerald-500" : evt.type === "inspection" ? "bg-blue-500" : "bg-amber-500",
            )} />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-medium text-foreground truncate">{evt.propertyAddress || evt.title}</p>
              <p className="text-[10px] text-muted-foreground">
                {evt.type === "inspection" ? "Inspection" : evt.type === "closing" ? "Closing" : "Deadline"} · Risk: {evt.urgency === "critical" ? "High" : evt.urgency === "high" ? "Medium" : "Low"}
              </p>
            </div>
            <ArrowRight className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
          </button>
        ))}
      </div>
      {deals[0]?.propertyId && (
        <Button
          size="sm"
          variant="secondary"
          className="w-full mt-2 text-xs h-8"
          onClick={() => navigate(`/properties/${deals[0].propertyId}`)}
        >
          View Deal
        </Button>
      )}
    </div>
  );
}

// ─── AI Recommendation ─────────────────────────────────────
function AIRecommendation({ topPriority, navigate }: { topPriority: CalendarEvent; navigate: ReturnType<typeof useNavigate> }) {
  const contactLabel = topPriority.contactName || topPriority.propertyAddress || "this contact";
  const lastDays = topPriority.lastContactDays;

  return (
    <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 flex items-start gap-2">
      <Zap className="h-4 w-4 text-primary shrink-0 mt-0.5" />
      <div className="flex-1">
        <p className="text-[11px] font-semibold text-foreground">Next Best Move</p>
        <p className="text-[11px] text-muted-foreground mt-0.5">
          Call {contactLabel} first.
          {lastDays && lastDays > 5
            ? ` Last contact was ${lastDays} days ago — deal probability increases +18% if contacted before noon.`
            : " Deal probability increases +18% if contacted before noon."}
        </p>
      </div>
      <Button
        size="sm"
        variant="default"
        className="text-xs h-7 shrink-0"
        onClick={() => navigateToEvent(navigate, topPriority)}
      >
        <Phone className="h-3 w-3 mr-1" />
        Call Now
      </Button>
    </div>
  );
}

// ─── Power Hour Impact Strip ───────────────────────────────
function PowerHourImpact({ callCount }: { callCount: number }) {
  const estConversations = Math.max(1, Math.round(callCount * 0.4));
  const lowRevenue = estConversations * 15;
  const highRevenue = estConversations * 32;

  return (
    <div className="rounded-lg border border-border bg-muted/30 p-2.5 flex items-center gap-2">
      <Target className="h-3.5 w-3.5 text-primary shrink-0" />
      <p className="text-[10px] text-muted-foreground">
        <span className="font-semibold text-foreground">Power Hour Impact (Est.):</span>{" "}
        {callCount} calls · {estConversations} warm conversation{estConversations !== 1 ? "s" : ""} · ${lowRevenue}–{highRevenue}k potential pipeline
      </p>
    </div>
  );
}

// ─── Main DailyAgenda Component ────────────────────────────
export function DailyAgenda({ events, teamMode = false }: { events: CalendarEvent[]; teamMode?: boolean }) {
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);

  const todayEvents = events.filter((e) => isToday(e.date));
  const overdueFollowups = events.filter((e) => e.isOverdue && e.type === "followup");
  const callsToMake = [...overdueFollowups, ...todayEvents.filter((e) => e.type === "followup" && !e.isOverdue)];
  const appointments = todayEvents.filter((e) => e.type === "appointment");
  const dealWatch = todayEvents.filter((e) => e.type === "offer_deadline" || e.type === "inspection" || e.type === "closing");
  const deadlines24h = events.filter((e) => {
    const hoursUntil = (e.date.getTime() - Date.now()) / (1000 * 60 * 60);
    return hoursUntil > 0 && hoursUntil <= 24 && (e.type === "offer_deadline" || e.type === "inspection");
  });

  // Hard deadlines today = deadlines expiring within 12h
  const hardDeadlineToday = events.some((e) => {
    const hoursUntil = (e.date.getTime() - Date.now()) / (1000 * 60 * 60);
    return hoursUntil > 0 && hoursUntil <= 12 && e.type === "offer_deadline";
  });

  // AI recommendation: pick highest priority item
  const topPriority = [...overdueFollowups].sort((a, b) => (b.lastContactDays || 0) - (a.lastContactDays || 0))[0];

  return (
    <div className="border-b border-border bg-card">
      {/* Header */}
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="w-full flex items-center justify-between px-6 py-3 hover:bg-muted/30 transition-colors"
      >
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
          </div>
          <div className="text-left">
            <h2 className="text-sm font-bold text-foreground">Today's Game Plan</h2>
            <p className="text-[10px] text-muted-foreground">AI-prioritized actions based on deals, conversations, and deadlines</p>
          </div>
          {teamMode && (
            <Badge variant="outline" className="text-[9px] ml-2 border-primary/30 text-primary">
              <Users className="h-2.5 w-2.5 mr-1" />
              Team
            </Badge>
          )}
        </div>
        {collapsed ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronUp className="h-4 w-4 text-muted-foreground" />}
      </button>

      {!collapsed && (
        <div className="px-6 pb-4 space-y-4">
          {/* Priority Focus — amber for risk, red only for hard deadlines */}
          <PriorityFocus overdueCount={overdueFollowups.length} deadlineCount={deadlines24h.length} hardDeadlineToday={hardDeadlineToday} />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <CallsSection calls={callsToMake} navigate={navigate} />
            <AppointmentsSection appointments={appointments} navigate={navigate} />
            <DealWatchSection deals={dealWatch} navigate={navigate} />
          </div>

          {/* Empty state when nothing actionable */}
          {callsToMake.length === 0 && appointments.length === 0 && dealWatch.length === 0 && (
            <div className="rounded-lg border border-dashed border-border p-4 text-center">
              <p className="text-xs text-muted-foreground">You're clear for today. Want to generate outreach?</p>
              <Button
                size="sm"
                variant="secondary"
                className="mt-2 text-xs h-8"
                onClick={() => navigate("/intel")}
              >
                <Sparkles className="h-3 w-3 mr-1.5" />
                Find Opportunities
              </Button>
            </div>
          )}

          {/* AI Recommendation */}
          {topPriority && <AIRecommendation topPriority={topPriority} navigate={navigate} />}

          {/* Power Hour Impact Strip */}
          {callsToMake.length > 0 && <PowerHourImpact callCount={callsToMake.length} />}

          {/* Power Hour + Clear the Board CTAs */}
          {callsToMake.length > 0 && (
            <div className="flex gap-2">
              <Button
                className="flex-1 h-10 gap-2"
                onClick={() => navigate("/communications?mode=power-hour")}
              >
                <Zap className="h-4 w-4" />
                Start Power Hour
              </Button>
              <Button
                variant="secondary"
                className="h-10 gap-2 text-xs"
                onClick={() => navigate("/communications?mode=power-hour")}
              >
                <Target className="h-3.5 w-3.5" />
                Clear Today's Board
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
