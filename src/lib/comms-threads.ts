import { format, isToday, isYesterday } from "date-fns";
import type { Activity, Contact } from "@/components/communications/comms-config";

export interface ThreadSource {
  id: string; name: string; type?: string | null; phone?: string | null; email?: string | null;
  address?: string | null; city?: string | null; state?: string | null; zip?: string | null; company?: string | null;
  last_contact_date?: string | null; updated_at?: string | null;
}
export interface ThreadMessage {
  id: string; channel: string; direction: string; subject?: string | null; body?: string | null;
  contact_name?: string | null; contact_email?: string | null; contact_phone?: string | null;
  contact_type?: string | null; created_at: string | null; is_read?: boolean | null; is_starred?: boolean | null;
  metadata?: any;
}
export interface ThreadCall {
  id: string; contact_name?: string | null; phone_number: string; to_number?: string | null; status?: string | null;
  disposition?: string | null; duration_seconds?: number | null; talk_time_seconds?: number | null;
  notes?: string | null; transcription?: string | null; created_at: string | null; direction?: string | null;
}

export const phoneKey = (p?: string | null) => {
  const d = (p || "").replace(/\D/g, "");
  return d.length >= 10 ? d.slice(-10) : "";
};
export const emailKey = (e?: string | null) => (e || "").trim().toLowerCase();

export function formatActivityTime(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isToday(d)) return `Today ${format(d, "h:mm a")}`;
  if (isYesterday(d)) return `Yesterday ${format(d, "h:mm a")}`;
  return format(d, "MMM d, h:mm a");
}

const initials = (name: string) => name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2) || "?";

const msgActivity = (m: ThreadMessage): Activity & { at: string } => ({
  id: m.id, at: m.created_at || "",
  channel: m.channel === "voicemail" ? "voicemail" : m.channel === "email" ? "email" : "sms",
  direction: m.direction, timestamp: formatActivityTime(m.created_at),
  subject: m.subject || undefined,
  content: (m.body || "") + (m.metadata?.status === "failed" ? "  (failed to send)" : ""),
});
const callActivity = (c: ThreadCall): Activity & { at: string } => {
  const s = c.talk_time_seconds ?? c.duration_seconds ?? 0;
  return {
    id: c.id, at: c.created_at || "", channel: "call", direction: c.direction || "outbound",
    timestamp: formatActivityTime(c.created_at),
    duration: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`,
    summary: c.notes || c.disposition || c.status || "Call",
  };
};

/** Joins real contacts with their real messages and calls (matched by phone or email). */
export function buildContactThreads(sources: ThreadSource[], messages: ThreadMessage[], calls: ThreadCall[]): Contact[] {
  type Acc = { contact: Contact; acts: (Activity & { at: string })[]; latest: string };
  const byPhone = new Map<string, Acc>();
  const byEmail = new Map<string, Acc>();
  const all: Acc[] = [];

  const register = (acc: Acc, phone?: string | null, email?: string | null) => {
    const pk = phoneKey(phone); const ek = emailKey(email);
    if (pk && !byPhone.has(pk)) byPhone.set(pk, acc);
    if (ek && !byEmail.has(ek)) byEmail.set(ek, acc);
  };

  for (const ds of sources) {
    const acc: Acc = {
      contact: {
        id: ds.id, dbId: ds.id, name: ds.name, address: ds.address || "No address",
        tag: ds.type ? ds.type.charAt(0).toUpperCase() + ds.type.slice(1) : "Contact",
        avatar: initials(ds.name), sentiment: "neutral", lastActivity: "—", unread: false, starred: false,
        activities: [], phone: ds.phone || undefined, email: ds.email || undefined, city: ds.city || undefined,
        state: ds.state || undefined, zip: ds.zip || undefined, company: ds.company || undefined, contactType: ds.type || undefined,
      },
      acts: [], latest: ds.last_contact_date || ds.updated_at || "",
    };
    all.push(acc); register(acc, ds.phone, ds.email);
  }

  const findOrCreate = (name: string | null | undefined, phone: string | null | undefined, email: string | null | undefined, type?: string | null) => {
    const pk = phoneKey(phone); const ek = emailKey(email);
    const hit = (pk && byPhone.get(pk)) || (ek && byEmail.get(ek));
    if (hit) return hit;
    const display = name || phone || email || "Unknown";
    const acc: Acc = {
      contact: {
        id: `thread:${pk || ek || display}`, name: display, address: "No address",
        tag: type ? type.charAt(0).toUpperCase() + type.slice(1) : "Contact", avatar: initials(display),
        sentiment: "neutral", lastActivity: "—", unread: false, starred: false, activities: [],
        phone: phone || undefined, email: email || undefined, contactType: type || undefined,
      },
      acts: [], latest: "",
    };
    all.push(acc); register(acc, phone, email);
    return acc;
  };

  for (const m of messages) {
    const acc = findOrCreate(m.contact_name, m.contact_phone, m.contact_email, m.contact_type);
    acc.acts.push(msgActivity(m));
    if (m.direction === "inbound" && m.is_read === false) acc.contact.unread = true;
    if (m.is_starred) acc.contact.starred = true;
  }
  for (const c of calls) {
    const acc = findOrCreate(c.contact_name, c.to_number || c.phone_number, null);
    acc.acts.push(callActivity(c));
  }

  for (const acc of all) {
    acc.acts.sort((a, b) => a.at.localeCompare(b.at));
    const last = acc.acts[acc.acts.length - 1];
    if (last?.at && last.at > acc.latest) acc.latest = last.at;
    acc.contact.activities = acc.acts.map(({ at, ...a }) => a);
    acc.contact.lastActivity = acc.latest ? formatActivityTime(acc.latest) : "—";
  }
  return all.sort((a, b) => b.latest.localeCompare(a.latest)).map((a) => a.contact);
}
