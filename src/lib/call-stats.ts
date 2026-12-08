export interface CallStatRow {
  status: string | null;
  disposition?: string | null;
  disposition_category?: string | null;
  duration_seconds?: number | null;
  talk_time_seconds?: number | null;
  created_at: string | null;
}

export interface CallStats {
  calls: number;
  connected: number;
  connectRate: number; // whole percent
  totalTalkSeconds: number;
  avgTalkSeconds: number;
  appointments: number;
}

const isConnected = (r: CallStatRow) =>
  (r.talk_time_seconds ?? 0) > 0 || r.status === "completed" && (r.duration_seconds ?? 0) > 0 && !/voicemail|no.?answer/i.test(r.disposition || "");

/** Aggregates real call rows. Scheduled-callback placeholders are excluded by the caller. */
export function computeCallStats(rows: CallStatRow[]): CallStats {
  const calls = rows.length;
  const connectedRows = rows.filter(isConnected);
  const connected = connectedRows.length;
  const totalTalkSeconds = connectedRows.reduce((s, r) => s + (r.talk_time_seconds ?? r.duration_seconds ?? 0), 0);
  const appointments = rows.filter((r) => /appointment/i.test(`${r.disposition || ""} ${r.disposition_category || ""}`)).length;
  return {
    calls,
    connected,
    connectRate: calls ? Math.round((connected / calls) * 100) : 0,
    totalTalkSeconds,
    avgTalkSeconds: connected ? Math.round(totalTalkSeconds / connected) : 0,
    appointments,
  };
}

export const formatSeconds = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export interface HistoryCallRow {
  status: string | null;
  disposition?: string | null;
  talk_time_seconds?: number | null;
  duration_seconds?: number | null;
  initiated_at?: string | null;
  created_at?: string | null;
}

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const HOURS = [9, 10, 11, 12, 13, 14, 15, 16];
const hourLabel = (h: number) => `${((h + 11) % 12) + 1}-${((h + 12) % 12) + 1}`;

/** Builds the call-history charts from real call rows. */
export function buildHistoryAnalytics(rows: HistoryCallRow[]) {
  const at = (r: HistoryCallRow) => new Date(r.initiated_at || r.created_at || 0);
  const answered = (r: HistoryCallRow) => (r.talk_time_seconds ?? 0) > 0;
  const appt = (r: HistoryCallRow) => /appointment/i.test(r.disposition || "");

  const volume = new Map<string, { date: string; made: number; answered: number; appointments: number }>();
  for (const r of [...rows].sort((a, b) => at(a).getTime() - at(b).getTime())) {
    const d = at(r);
    const key = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const v = volume.get(key) || { date: key, made: 0, answered: 0, appointments: 0 };
    v.made++; if (answered(r)) v.answered++; if (appt(r)) v.appointments++;
    volume.set(key, v);
  }

  const dispoColors: [string, RegExp, string][] = [
    ["Appointment Set", /appointment/i, "hsl(var(--success))"],
    ["Interested", /^(?!.*not).*interested/i, "hsl(var(--info))"],
    ["Left Voicemail", /voicemail/i, "hsl(var(--warning))"],
    ["Not Interested", /not interested/i, "hsl(var(--destructive))"],
  ];
  const dcount: Record<string, number> = {};
  for (const r of rows) {
    const d = r.disposition || "";
    const hit = dispoColors.find(([, re]) => re.test(d));
    const name = hit ? hit[0] : r.status === "no-answer" || /no.?answer/i.test(d) ? "No Answer" : "Other";
    dcount[name] = (dcount[name] || 0) + 1;
  }
  const colorFor = (n: string) => dispoColors.find(([k]) => k === n)?.[2] || (n === "No Answer" ? "hsl(var(--muted-foreground))" : "hsl(var(--accent))");
  const dispositionData = Object.entries(dcount).map(([name, value]) => ({ name, value, color: colorFor(name) }));

  const ranges: [string, number, number][] = [["<30s", 0, 30], ["30s-1m", 30, 60], ["1-2m", 60, 120], ["2-5m", 120, 300], ["5-10m", 300, 600], [">10m", 600, Infinity]];
  const durationData = ranges.map(([range, lo, hi]) => ({
    range, count: rows.filter((r) => { const s = r.talk_time_seconds ?? r.duration_seconds ?? 0; return s >= lo && s < hi && (s > 0 || lo === 0); }).length,
  }));

  const heatmapData = HOURS.map((h) => {
    const row: any = { hour: hourLabel(h) };
    for (const day of DAY_KEYS.slice(1)) {
      const inCell = rows.filter((r) => { const d = at(r); return d.getHours() === h && DAY_KEYS[d.getDay()] === day; });
      row[day] = inCell.length ? Math.round((inCell.filter(answered).length / inCell.length) * 100) : 0;
    }
    return row as { hour: string; mon: number; tue: number; wed: number; thu: number; fri: number; sat: number };
  });

  const conn = rows.filter(answered);
  return {
    volumeData: [...volume.values()],
    dispositionData,
    durationData,
    heatmapData,
    stats: {
      avgCallsToReach: conn.length ? rows.length / conn.length : 0,
      avgTalkTime: conn.length ? Math.round(conn.reduce((s, r) => s + (r.talk_time_seconds ?? 0), 0) / conn.length) : 0,
      conversionRate: conn.length ? (rows.filter(appt).length / conn.length) * 100 : 0,
    },
  };
}
