import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrganizationId } from "@/hooks/useOrganizationId";

/**
 * A marketplace listing backed by a real Dispo deal (dispo_deals) that the
 * workspace has published (status active / under contract / sold).
 * Unknown values are null — never invented. Render null as "—".
 */
export interface MarketplaceDeal {
  id: string;
  propertyId: string | null;
  address: string;
  city: string;
  state: string;
  zip: string;
  county: string;
  price: number | null;
  arv: number | null;
  /** asking price as a % of ARV, only when both are known */
  arvPercent: number | null;
  repairEstimate: number | null;
  assignmentFee: number | null;
  propertyType: string;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  lotSqft: number | null;
  yearBuilt: number | null;
  description: string | null;
  tags: string[];
  isNew: boolean;
  isFavorite: boolean;
  imageUrl: string;
  images?: string[];
  lat: number | null;
  lng: number | null;
  createdAt: string;
  status?: "new" | "for_sale" | "sold";
  viewCount: number | null;
  interestCount: number | null;
  compsData: unknown;
}

export interface MarketplaceFilters {
  address: string;
  leadType: string;
  homeTypes: string[];
  priceMin: string;
  priceMax: string;
  bedsMin: string;
  bathsMin: string;
}

const HOME_TYPE_MAP: Record<string, string[]> = {
  houses: ["single family", "sfh", "single_family", "house"],
  townhomes: ["townhouse", "townhome"],
  "multi-family": ["duplex", "triplex", "fourplex", "multi-family", "multi_family", "multifamily"],
  condos: ["condo", "co-op"],
  "lots-land": ["land", "lot", "vacant land"],
  apartments: ["apartment"],
  manufactured: ["mobile home", "manufactured"],
};

const NEW_DAYS = 7;

function photoUrls(photos: unknown): string[] {
  if (!Array.isArray(photos)) return [];
  return photos
    .map((p: any) => (typeof p === "string" ? p : p?.url))
    .filter((u: unknown): u is string => typeof u === "string" && u.length > 0);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapDispoDeal(row: any): MarketplaceDeal {
  const price = row.asking_price != null ? Number(row.asking_price) : null;
  const arv = row.arv != null ? Number(row.arv) : null;
  const images = photoUrls(row.photos);
  const published = row.published_at || row.created_at;
  const ageDays = (Date.now() - new Date(published).getTime()) / 86_400_000;
  const tags = [row.property_type, ...(row.investment_highlights || [])].filter(Boolean);
  return {
    id: row.id,
    propertyId: row.property_id,
    address: row.address || row.title || "",
    city: row.city || "",
    state: row.state || "",
    zip: row.zip || "",
    county: row.county || "",
    price,
    arv,
    arvPercent: price && arv ? Math.round((price / arv) * 100) : null,
    repairEstimate: row.repair_estimate != null ? Number(row.repair_estimate) : null,
    assignmentFee: row.show_assignment_fee && row.assignment_fee != null ? Number(row.assignment_fee) : null,
    propertyType: row.property_type || "",
    beds: row.beds,
    baths: row.baths != null ? Number(row.baths) : null,
    sqft: row.sqft,
    lotSqft: row.lot_sqft,
    yearBuilt: row.year_built,
    description: row.description,
    tags,
    isNew: row.status === "active" && ageDays <= NEW_DAYS,
    isFavorite: false,
    imageUrl: images[0] || "",
    images,
    lat: row.properties?.latitude != null ? Number(row.properties.latitude) : null,
    lng: row.properties?.longitude != null ? Number(row.properties.longitude) : null,
    createdAt: published,
    status: row.status === "sold" ? "sold" : ageDays <= NEW_DAYS ? "new" : "for_sale",
    viewCount: row.view_count,
    interestCount: row.interest_count,
    compsData: row.comps_data,
  };
}

export function filterAndSortDeals(all: MarketplaceDeal[], filters: MarketplaceFilters, sortBy: string) {
  let result = [...all];
  if (filters.address) {
    const s = filters.address.toLowerCase();
    result = result.filter((d) =>
      [d.address, d.city, d.county, d.zip, d.state].some((v) => v.toLowerCase().includes(s)),
    );
  }
  if (filters.leadType && filters.leadType !== "all") {
    const needle = filters.leadType.replace(/-/g, " ");
    result = result.filter((d) => d.tags.some((t) => t.toLowerCase().includes(needle)));
  }
  if (filters.homeTypes?.length && filters.homeTypes.length < Object.keys(HOME_TYPE_MAP).length) {
    const allowed = filters.homeTypes.flatMap((h) => HOME_TYPE_MAP[h] || []);
    result = result.filter((d) => allowed.includes(d.propertyType.toLowerCase()));
  }
  const n = (v: string) => (v ? Number(v) : NaN);
  if (!isNaN(n(filters.priceMin))) result = result.filter((d) => d.price != null && d.price >= n(filters.priceMin));
  if (!isNaN(n(filters.priceMax))) result = result.filter((d) => d.price != null && d.price <= n(filters.priceMax));
  if (!isNaN(n(filters.bedsMin))) result = result.filter((d) => d.beds != null && d.beds >= n(filters.bedsMin));
  if (!isNaN(n(filters.bathsMin))) result = result.filter((d) => d.baths != null && d.baths >= n(filters.bathsMin));

  const t = (d: MarketplaceDeal) => new Date(d.createdAt).getTime();
  const nullLast = (a: number | null, b: number | null, dir: 1 | -1) =>
    a == null ? 1 : b == null ? -1 : (a - b) * dir;
  switch (sortBy) {
    case "oldest": result.sort((a, b) => t(a) - t(b)); break;
    case "price_low": result.sort((a, b) => nullLast(a.price, b.price, 1)); break;
    case "price_high": result.sort((a, b) => nullLast(a.price, b.price, -1)); break;
    case "arv": result.sort((a, b) => nullLast(a.arvPercent, b.arvPercent, 1)); break;
    case "most_viewed": result.sort((a, b) => nullLast(a.viewCount, b.viewCount, -1)); break;
    default: result.sort((a, b) => t(b) - t(a));
  }
  return result;
}

export function useMarketplaceDealRows() {
  const orgId = useCurrentOrganizationId();
  return useQuery({
    queryKey: ["marketplace-deals", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("dispo_deals")
        .select("*, properties(latitude, longitude)")
        .eq("organization_id", orgId!)
        .in("status", ["active", "under_contract", "sold"])
        .order("published_at", { ascending: false, nullsFirst: false });
      if (error) throw error;
      return (data || []).map(mapDispoDeal);
    },
  });
}

interface Options {
  filters: MarketplaceFilters;
  sortBy: string;
  page: number;
  perPage: number;
}

export function useMarketplaceDeals({ filters, sortBy, page, perPage }: Options) {
  const q = useMarketplaceDealRows();
  const filtered = useMemo(() => filterAndSortDeals(q.data || [], filters, sortBy), [q.data, filters, sortBy]);
  const start = (page - 1) * perPage;
  return {
    deals: filtered.slice(start, start + perPage),
    allDeals: q.data || [],
    totalCount: filtered.length,
    totalPages: Math.ceil(filtered.length / perPage),
    isLoading: q.isLoading,
    error: q.error,
  };
}

export function useMarketplaceDeal(id: string | undefined) {
  const orgId = useCurrentOrganizationId();
  return useQuery({
    queryKey: ["marketplace-deal", orgId, id],
    enabled: !!orgId && !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("dispo_deals")
        .select("*, properties(latitude, longitude)")
        .eq("organization_id", orgId!)
        .eq("id", id!)
        .maybeSingle();
      if (error) throw error;
      return data ? mapDispoDeal(data) : null;
    },
  });
}

/** Format a possibly-unknown number; unknown renders as an em dash. */
export const fmtMoney = (v: number | null | undefined) =>
  v == null || isNaN(v) ? "—" : `$${Math.round(v).toLocaleString()}`;
export const fmtNum = (v: number | null | undefined) =>
  v == null || isNaN(v) ? "—" : v.toLocaleString();
