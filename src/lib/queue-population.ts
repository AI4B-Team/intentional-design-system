import { supabase } from "@/integrations/supabase/client";

export interface QueueCandidate {
  contact_name: string | null;
  phone_number: string;
  email?: string | null;
  property_id?: string | null;
  property_address?: string | null;
  property_city?: string | null;
  property_state?: string | null;
  list_record_id?: string | null;
}

export const phoneDigits = (p: string) => p.replace(/\D/g, "");

/** Parses "Name, Phone" or "Phone" lines. Lines without a 10+ digit phone are skipped. */
export function parseManualEntries(text: string): QueueCandidate[] {
  const out: QueueCandidate[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(",").map((p) => p.trim()).filter(Boolean);
    const phonePart = [...parts].reverse().find((p) => phoneDigits(p).length >= 10);
    if (!phonePart) continue;
    const name = parts.filter((p) => p !== phonePart).join(" ").trim() || null;
    out.push({ contact_name: name, phone_number: phonePart });
  }
  return out;
}

/** Removes duplicate phone numbers (last 10 digits), keeping the first occurrence. */
export function dedupeByPhone(rows: QueueCandidate[]): QueueCandidate[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    const k = phoneDigits(r.phone_number).slice(-10);
    if (k.length < 10 || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export type QueueSource =
  | { type: "properties"; motivationMin: number; motivationMax: number; skipDnc: boolean }
  | { type: "list"; listId: string }
  | { type: "followups"; range: "today" | "week" }
  | { type: "contacts"; contactType: string }
  | { type: "manual"; text: string };

const LIMIT = 1000;

export async function gatherQueueCandidates(organizationId: string, src: QueueSource): Promise<QueueCandidate[]> {
  let rows: QueueCandidate[] = [];
  if (src.type === "properties") {
    let q = supabase.from("properties")
      .select("id, owner_name, owner_phone, owner_email, address, city, state, motivation_score, phone_dnc")
      .eq("organization_id", organizationId).not("owner_phone", "is", null).limit(LIMIT);
    if (src.motivationMin > 0) q = q.gte("motivation_score", src.motivationMin);
    if (src.motivationMax < 1000) q = q.lte("motivation_score", src.motivationMax);
    if (src.skipDnc) q = q.or("phone_dnc.is.null,phone_dnc.eq.false");
    const { data, error } = await q;
    if (error) throw error;
    rows = (data ?? []).map((p) => ({
      contact_name: p.owner_name, phone_number: p.owner_phone!, email: p.owner_email, property_id: p.id,
      property_address: p.address, property_city: p.city, property_state: p.state,
    }));
  } else if (src.type === "list") {
    const { data, error } = await supabase.from("list_records")
      .select("id, owner_name, owner_first_name, owner_last_name, phone, email, address, city, state, property_id")
      .eq("list_id", src.listId).not("phone", "is", null).limit(LIMIT);
    if (error) throw error;
    rows = (data ?? []).map((r) => ({
      contact_name: r.owner_name || [r.owner_first_name, r.owner_last_name].filter(Boolean).join(" ") || null,
      phone_number: r.phone!, email: r.email, property_id: r.property_id, list_record_id: r.id,
      property_address: r.address, property_city: r.city, property_state: r.state,
    }));
  } else if (src.type === "followups") {
    const end = new Date();
    if (src.range === "week") end.setDate(end.getDate() + 7);
    const ymd = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`;
    const { data, error } = await supabase.from("calls")
      .select("contact_name, phone_number, property_id")
      .eq("organization_id", organizationId).not("follow_up_date", "is", null)
      .is("follow_up_completed_at", null).lte("follow_up_date", ymd).limit(LIMIT);
    if (error) throw error;
    rows = (data ?? []).map((c) => ({ contact_name: c.contact_name, phone_number: c.phone_number, property_id: c.property_id }));
  } else if (src.type === "contacts") {
    let q = supabase.from("deal_sources").select("name, phone, email, address, city, state")
      .eq("organization_id", organizationId).not("phone", "is", null).limit(LIMIT);
    if (src.contactType !== "all") q = q.eq("type", src.contactType);
    const { data, error } = await q;
    if (error) throw error;
    rows = (data ?? []).map((d) => ({
      contact_name: d.name, phone_number: d.phone!, email: d.email,
      property_address: d.address, property_city: d.city, property_state: d.state,
    }));
  } else {
    rows = parseManualEntries(src.text);
  }
  return dedupeByPhone(rows);
}

/** Recomputes a queue's totals from its contacts (RLS-scoped) and saves them. */
export async function refreshQueueCounts(queueId: string) {
  const { data, error } = await supabase.from("call_queue_contacts").select("status, outcome").eq("queue_id", queueId).limit(5000);
  if (error) throw error;
  const rows = data ?? [];
  const { error: upErr } = await supabase.from("call_queues").update({
    total_contacts: rows.length,
    contacts_remaining: rows.filter((r) => !r.status || r.status === "pending").length,
    contacts_completed: rows.filter((r) => r.status === "completed").length,
    contacts_reached: rows.filter((r) => r.outcome).length,
    updated_at: new Date().toISOString(),
  }).eq("id", queueId);
  if (upErr) throw upErr;
}
