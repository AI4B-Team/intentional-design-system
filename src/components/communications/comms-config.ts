import { Phone, MessageCircle, Mail, Voicemail, Play, Mic, Zap, Target, Users } from "lucide-react";
import type { ExecutionMode } from "@/contexts/CallContext";

// ============================================================================
// CALLING MODE THEME CONFIG
// ============================================================================
export type CallingModeKey = "start" | "voice" | "listen";

export const MODE_THEME: Record<CallingModeKey, {
  label: string;
  accent: string;
  bg: string;
  border: string;
  badge: string;
  badgeText: string;
  dot: string;
  headerBg: string;
}> = {
  start: {
    label: "LIVE: Human",
    accent: "text-emerald-600",
    bg: "bg-emerald-500/[0.03]",
    border: "border-emerald-500/20",
    badge: "bg-emerald-500/10",
    badgeText: "text-emerald-600",
    dot: "bg-emerald-500",
    headerBg: "bg-emerald-500/[0.04]",
  },
  voice: {
    label: "LIVE: AI Agent",
    accent: "text-blue-600",
    bg: "bg-blue-500/[0.03]",
    border: "border-blue-500/20",
    badge: "bg-blue-500/10",
    badgeText: "text-blue-600",
    dot: "bg-blue-500",
    headerBg: "bg-blue-500/[0.04]",
  },
  listen: {
    label: "LIVE: Hybrid",
    accent: "text-violet-600",
    bg: "bg-violet-500/[0.03]",
    border: "border-violet-500/20",
    badge: "bg-violet-500/10",
    badgeText: "text-violet-600",
    dot: "bg-violet-500",
    headerBg: "bg-violet-500/[0.04]",
  },
};

// ============================================================================
// EXECUTION MODE THEME CONFIG
// ============================================================================
export const EXECUTION_MODE_THEME: Record<ExecutionMode, {
  label: string;
  icon: React.ElementType;
  bg: string;
  text: string;
  border: string;
}> = {
  manual: { label: "Manual", icon: Play, bg: "bg-muted", text: "text-muted-foreground", border: "border-border" },
  "power-hour": { label: "Power Hour", icon: Zap, bg: "bg-amber-500/10", text: "text-amber-600", border: "border-amber-500/20" },
  campaign: { label: "Campaign", icon: Target, bg: "bg-violet-500/10", text: "text-violet-600", border: "border-violet-500/20" },
  team: { label: "Team", icon: Users, bg: "bg-blue-500/10", text: "text-blue-600", border: "border-blue-500/20" },
};

// ============================================================================
// CHANNEL CONFIG
// ============================================================================
export const CHANNEL_CONFIG: Record<string, { icon: React.ElementType; label: string; colorClass: string; bgClass: string }> = {
  call: { icon: Phone, label: "Call", colorClass: "text-violet-500", bgClass: "bg-violet-500/10" },
  sms: { icon: MessageCircle, label: "SMS", colorClass: "text-blue-500", bgClass: "bg-blue-500/10" },
  email: { icon: Mail, label: "Email", colorClass: "text-amber-500", bgClass: "bg-amber-500/10" },
  voicemail: { icon: Voicemail, label: "Voicemail", colorClass: "text-red-500", bgClass: "bg-red-500/10" },
};

// ============================================================================
// TYPES
// ============================================================================
export interface Activity {
  id: string;
  channel: string;
  direction: string;
  timestamp: string;
  duration?: string;
  summary?: string;
  content?: string;
  subject?: string;
  sentiment?: string;
  aiSuggestion?: string;
}

export interface Contact {
  id: string;
  name: string;
  address: string;
  tag: string;
  avatar: string;
  sentiment: string;
  lastActivity: string;
  unread: boolean;
  starred: boolean;
  activities: Activity[];
  dbId?: string;
  phone?: string;
  email?: string;
  city?: string;
  state?: string;
  zip?: string;
  company?: string;
  contactType?: string;
}
