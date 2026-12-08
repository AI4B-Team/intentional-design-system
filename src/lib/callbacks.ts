export interface CallbackRow {
  id: string;
  contact_name: string | null;
  phone_number: string;
  follow_up_date: string | null; // yyyy-MM-dd
  follow_up_time: string | null;
  follow_up_notes: string | null;
  disposition: string | null;
  property_id?: string | null;
}

export interface CallbackGroups<T> { overdue: T[]; today: T[]; tomorrow: T[]; later: T[] }

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Buckets open callbacks by their follow-up date relative to `now` (local calendar days). */
export function groupCallbacks<T extends { follow_up_date: string | null }>(rows: T[], now = new Date()): CallbackGroups<T> {
  const today = ymd(now);
  const t = new Date(now); t.setDate(t.getDate() + 1);
  const tomorrow = ymd(t);
  const groups: CallbackGroups<T> = { overdue: [], today: [], tomorrow: [], later: [] };
  for (const r of rows) {
    if (!r.follow_up_date) continue;
    const d = r.follow_up_date.slice(0, 10);
    if (d < today) groups.overdue.push(r);
    else if (d === today) groups.today.push(r);
    else if (d === tomorrow) groups.tomorrow.push(r);
    else groups.later.push(r);
  }
  return groups;
}
