import { describe, it, expect } from "vitest";
import { deriveOptimalTiming } from "@/components/properties/property-detail/negotiation-coach-tab";

describe("deriveOptimalTiming", () => {
  it("returns no suggestion with fewer than 3 answered calls", () => {
    const t = deriveOptimalTiming(["2026-12-01T15:00:00", "2026-12-02T15:00:00"]);
    expect(t.bestDay).toBeNull();
    expect(t.bestTime).toBeNull();
  });
  it("picks the day and 2-hour window with the most answered calls", () => {
    // Dec 1 and Dec 8 2026 are Tuesdays
    const t = deriveOptimalTiming(["2026-12-01T10:30:00", "2026-12-08T11:15:00", "2026-12-03T16:00:00"]);
    expect(t.bestDay).toBe("Tuesday");
    expect(t.bestTime).toBe("10:00 AM - 12:00 PM");
  });
});
