import { describe, it, expect } from "vitest";
import { groupCallbacks } from "./callbacks";

describe("groupCallbacks", () => {
  const now = new Date(2026, 11, 8, 10, 0);
  it("buckets callbacks into overdue, today, tomorrow and later", () => {
    const g = groupCallbacks([
      { follow_up_date: "2026-12-07" }, { follow_up_date: "2026-12-08" },
      { follow_up_date: "2026-12-09" }, { follow_up_date: "2026-12-20" }, { follow_up_date: null },
    ], now);
    expect(g.overdue).toHaveLength(1);
    expect(g.today).toHaveLength(1);
    expect(g.tomorrow).toHaveLength(1);
    expect(g.later).toHaveLength(1);
  });
});
