import { describe, it, expect } from "vitest";
import { computeCallStats } from "./call-stats";

describe("computeCallStats", () => {
  it("returns zeros for no calls", () => {
    expect(computeCallStats([])).toMatchObject({ calls: 0, connected: 0, connectRate: 0, avgTalkSeconds: 0 });
  });
  it("counts connections, talk time and appointments from real rows", () => {
    const s = computeCallStats([
      { status: "completed", talk_time_seconds: 120, created_at: "x", disposition: "Appointment Set" },
      { status: "completed", talk_time_seconds: 60, created_at: "x" },
      { status: "no-answer", created_at: "x" },
      { status: "completed", duration_seconds: 30, disposition: "Left Voicemail", created_at: "x" },
    ]);
    expect(s).toMatchObject({ calls: 4, connected: 2, connectRate: 50, totalTalkSeconds: 180, avgTalkSeconds: 90, appointments: 1 });
  });
});

import { buildHistoryAnalytics } from "./call-stats";
describe("buildHistoryAnalytics", () => {
  it("is empty for no calls", () => {
    const a = buildHistoryAnalytics([]);
    expect(a.volumeData).toEqual([]);
    expect(a.dispositionData).toEqual([]);
    expect(a.stats.avgTalkTime).toBe(0);
  });
  it("counts real dispositions", () => {
    const a = buildHistoryAnalytics([
      { status: "completed", disposition: "Appointment Set", talk_time_seconds: 200, initiated_at: "2026-12-07T15:00:00Z" },
      { status: "no-answer", initiated_at: "2026-12-07T16:00:00Z" },
    ]);
    expect(a.dispositionData.map((d) => d.name).sort()).toEqual(["Appointment Set", "No Answer"]);
    expect(a.stats.conversionRate).toBe(100);
  });
});
