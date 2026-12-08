import { describe, it, expect } from "vitest";
import { arvFromComps, matchBuyBox, compSimilarity } from "./dealMatching";

describe("arvFromComps", () => {
  it("uses average sold $/sqft times subject sqft", () => {
    const r = arvFromComps({ sqft: 1000 }, [{ salePrice: 200000, sqft: 1000 }, { salePrice: 300000, sqft: 1000 }]);
    expect(r?.arv).toBe(250000);
  });
  it("returns null without any priced comp (no fake ARV)", () => {
    expect(arvFromComps({ sqft: 1000 }, [{ salePrice: null, sqft: 900 }])).toBeNull();
  });
});

describe("matchBuyBox", () => {
  it("scores only the criteria the buyer set", () => {
    const r = matchBuyBox({ markets: ["Tampa"], max_price: 200000 }, { city: "Tampa", state: "FL", price: 250000 });
    expect(r.score).toBe(50);
    expect(r.checks.find((c) => c.label === "Price")?.passed).toBe(false);
  });
  it("gives no score when the buyer has no buy box", () => {
    expect(matchBuyBox({}, { city: "Tampa" }).score).toBeNull();
  });
});

describe("compSimilarity", () => {
  it("is null when nothing is comparable", () => {
    expect(compSimilarity({ sqft: null }, { salePrice: 1, sqft: null })).toBeNull();
  });
});
