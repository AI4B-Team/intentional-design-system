/**
 * Real, explainable math for comps and buyer matching. No random values:
 * every number comes from stored records, and unknown inputs are skipped
 * (and reported) instead of guessed.
 */

export interface CompLike {
  salePrice: number | null;
  sqft: number | null;
  beds?: number | null;
  baths?: number | null;
}

export interface SubjectLike {
  sqft: number | null;
  beds?: number | null;
  baths?: number | null;
}

/** 0-100 similarity from beds/baths/sqft differences; null when nothing is comparable. */
export function compSimilarity(subject: SubjectLike, comp: CompLike): number | null {
  const parts: number[] = [];
  if (subject.sqft && comp.sqft) parts.push(Math.max(0, 1 - Math.abs(subject.sqft - comp.sqft) / subject.sqft));
  if (subject.beds != null && comp.beds != null) parts.push(Math.max(0, 1 - Math.abs(subject.beds - comp.beds) * 0.25));
  if (subject.baths != null && comp.baths != null) parts.push(Math.max(0, 1 - Math.abs(subject.baths - comp.baths) * 0.25));
  if (!parts.length) return null;
  return Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100);
}

/**
 * ARV from selected comps: average sold $/sqft × subject sqft when sqft is known,
 * otherwise the average sale price. Returns null when no comp has a sale price.
 */
export function arvFromComps(subject: SubjectLike, comps: CompLike[]) {
  const priced = comps.filter((c) => c.salePrice && c.salePrice > 0);
  if (!priced.length) return null;
  const withPpsf = priced.filter((c) => c.sqft && c.sqft > 0);
  const avgPrice = priced.reduce((s, c) => s + (c.salePrice as number), 0) / priced.length;
  if (subject.sqft && withPpsf.length) {
    const avgPpsf = withPpsf.reduce((s, c) => s + (c.salePrice as number) / (c.sqft as number), 0) / withPpsf.length;
    return { arv: Math.round(avgPpsf * subject.sqft), avgPricePerSqft: Math.round(avgPpsf), avgSalePrice: Math.round(avgPrice), count: priced.length, method: "price_per_sqft" as const };
  }
  return { arv: Math.round(avgPrice), avgPricePerSqft: null, avgSalePrice: Math.round(avgPrice), count: priced.length, method: "average_price" as const };
}

export interface BuyBox {
  markets?: string[] | null;
  zip_codes?: string[] | null;
  property_types?: string[] | null;
  min_price?: number | null;
  max_price?: number | null;
  min_arv?: number | null;
  max_arv?: number | null;
  min_equity_pct?: number | null;
}

export interface MatchProperty {
  city?: string | null;
  state?: string | null;
  county?: string | null;
  zip?: string | null;
  propertyType?: string | null;
  price?: number | null;
  arv?: number | null;
}

export interface MatchCheck {
  label: string;
  passed: boolean;
  detail: string;
}

export interface MatchResult {
  /** share of the buyer's stated criteria this property meets, 0-100; null when the buyer has no criteria */
  score: number | null;
  checks: MatchCheck[];
  explanation: string;
}

const norm = (s: string | null | undefined) => (s || "").trim().toLowerCase();
const money = (n: number) => `$${Math.round(n).toLocaleString()}`;

/** Compare a buyer's stated buy box against a real property. Only criteria the buyer set are scored. */
export function matchBuyBox(box: BuyBox, p: MatchProperty): MatchResult {
  const checks: MatchCheck[] = [];
  const markets = (box.markets || []).map(norm).filter(Boolean);
  const zips = (box.zip_codes || []).map(norm).filter(Boolean);
  if (markets.length || zips.length) {
    const locs = [p.city, p.county, p.state, p.city && p.state ? `${p.city}, ${p.state}` : null].map(norm).filter(Boolean);
    const inZip = !!p.zip && zips.includes(norm(p.zip));
    const inMarket = markets.some((m) => locs.some((l) => l === m || l.includes(m) || m.includes(l)));
    checks.push({ label: "Location", passed: inZip || inMarket, detail: inZip || inMarket ? `Buys in ${p.zip && inZip ? p.zip : p.city || p.state}` : `Buys in ${[...markets, ...zips].slice(0, 3).join(", ")}` });
  }
  const types = (box.property_types || []).map(norm).filter(Boolean);
  if (types.length) {
    const t = norm(p.propertyType);
    const ok = !!t && types.some((x) => x === t || t.includes(x) || x.includes(t));
    checks.push({ label: "Property type", passed: ok, detail: ok ? `Wants ${p.propertyType}` : `Wants ${types.join(", ")}` });
  }
  if (box.min_price != null || box.max_price != null) {
    const ok = p.price != null && (box.min_price == null || p.price >= box.min_price) && (box.max_price == null || p.price <= box.max_price);
    const range = `${box.min_price != null ? money(box.min_price) : "any"} – ${box.max_price != null ? money(box.max_price) : "any"}`;
    checks.push({ label: "Price", passed: ok, detail: p.price == null ? "Asking price unknown" : `${money(p.price)} vs range ${range}` });
  }
  if (box.min_arv != null || box.max_arv != null) {
    const ok = p.arv != null && (box.min_arv == null || p.arv >= box.min_arv) && (box.max_arv == null || p.arv <= box.max_arv);
    checks.push({ label: "ARV", passed: ok, detail: p.arv == null ? "ARV unknown" : `${money(p.arv)} ARV` });
  }
  if (box.min_equity_pct != null) {
    const eq = p.arv && p.price != null ? ((p.arv - p.price) / p.arv) * 100 : null;
    const ok = eq != null && eq >= box.min_equity_pct;
    checks.push({ label: "Equity", passed: ok, detail: eq == null ? "Equity unknown" : `${Math.round(eq)}% vs ${box.min_equity_pct}% minimum` });
  }
  if (!checks.length) return { score: null, checks, explanation: "This buyer has no buy box criteria saved yet." };
  const passed = checks.filter((c) => c.passed).length;
  const score = Math.round((passed / checks.length) * 100);
  return { score, checks, explanation: `Meets ${passed} of ${checks.length} buy box criteria.` };
}
