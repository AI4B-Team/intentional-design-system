import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrganizationId } from "@/hooks/useOrganizationId";
import { compSimilarity, type SubjectLike } from "@/lib/dealMatching";

export interface RealComp {
  id: string;
  address: string;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  salePrice: number | null;
  pricePerSqft: number | null;
  distanceMiles: number | null;
  similarity: number | null;
  saleDate: string | null;
  quality: "excellent" | "good";
  saleType: string;
  lat: number | null;
  lng: number | null;
  isSelected: boolean;
  source: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapCompRow(row: any, subject?: SubjectLike): RealComp {
  const salePrice = row.sale_price != null ? Number(row.sale_price) : null;
  const sqft = row.sqft ?? null;
  const sim = subject ? compSimilarity(subject, { salePrice, sqft, beds: row.beds, baths: row.baths != null ? Number(row.baths) : null }) : null;
  return {
    id: row.id,
    address: [row.address, row.city].filter(Boolean).join(", "),
    beds: row.beds ?? null,
    baths: row.baths != null ? Number(row.baths) : null,
    sqft,
    salePrice,
    pricePerSqft: row.price_per_sqft != null ? Number(row.price_per_sqft) : salePrice && sqft ? Math.round(salePrice / sqft) : null,
    distanceMiles: row.distance_miles != null ? Number(row.distance_miles) : null,
    similarity: sim,
    saleDate: row.sale_date,
    quality: sim != null && sim >= 85 ? "excellent" : "good",
    saleType: row.sale_type || "—",
    lat: row.latitude != null ? Number(row.latitude) : null,
    lng: row.longitude != null ? Number(row.longitude) : null,
    isSelected: !!row.is_selected,
    source: row.source,
  };
}

/** Sold comps stored for a subject property (comps table). */
export function useSubjectComps(propertyId: string | null | undefined, subject?: SubjectLike) {
  const orgId = useCurrentOrganizationId();
  return useQuery({
    queryKey: ["subject-comps", orgId, propertyId],
    enabled: !!orgId && !!propertyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("comps")
        .select("*")
        .eq("organization_id", orgId!)
        .eq("subject_property_id", propertyId!)
        .order("sale_date", { ascending: false });
      if (error) throw error;
      return (data || []).map((r) => mapCompRow(r, subject));
    },
  });
}

/** Rent comps stored for a property. */
export function useRentComps(propertyId: string | null | undefined) {
  return useQuery({
    queryKey: ["rent-comps", propertyId],
    enabled: !!propertyId,
    queryFn: async () => {
      const { data, error } = await supabase.from("rent_comps").select("*").eq("property_id", propertyId!).order("listed_date", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });
}

/** Latest stored market snapshot for a zip / city (market_data). */
export function useMarketSnapshot(loc: { zip?: string | null; city?: string | null; state?: string | null }) {
  const orgId = useCurrentOrganizationId();
  return useQuery({
    queryKey: ["market-data", orgId, loc.zip, loc.city, loc.state],
    enabled: !!orgId && !!(loc.zip || loc.city),
    queryFn: async () => {
      let q = supabase.from("market_data").select("*").eq("organization_id", orgId!).order("data_date", { ascending: false }).limit(24);
      q = loc.zip ? q.eq("location_value", loc.zip) : q.ilike("city", loc.city!);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
  });
}

export type CashBuyer = {
  id: string;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  email: string | null;
  phone: string | null;
  markets: string[] | null;
  zip_codes: string[] | null;
  property_types: string[] | null;
  min_price: number | null;
  max_price: number | null;
  min_arv: number | null;
  max_arv: number | null;
  min_equity_pct: number | null;
  buying_strategy: string[] | null;
  can_close_days: number | null;
  funding_type: string | null;
  is_verified: boolean | null;
  proof_of_funds_verified: boolean | null;
  deals_viewed: number | null;
  deals_interested: number | null;
  deals_purchased: number | null;
  total_purchase_volume: number | null;
  last_active_at: string | null;
  buyer_rating: number | null;
  tags: string[] | null;
  status: string | null;
  notes: string | null;
  created_at: string;
};

export const buyerName = (b: Pick<CashBuyer, "full_name" | "first_name" | "last_name" | "company_name" | "email">) =>
  b.full_name || [b.first_name, b.last_name].filter(Boolean).join(" ") || b.company_name || b.email || "Unnamed buyer";

export const buyerType = (b: Pick<CashBuyer, "buying_strategy">): "flipper" | "landlord" =>
  (b.buying_strategy || []).some((s) => /rent|hold|landlord|brrrr/i.test(s)) ? "landlord" : "flipper";

/** Workspace cash buyers (cash_buyers). */
export function useOrgCashBuyers() {
  const orgId = useCurrentOrganizationId();
  return useQuery({
    queryKey: ["org-cash-buyers", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase.from("cash_buyers").select("*").eq("organization_id", orgId!).order("last_active_at", { ascending: false, nullsFirst: false }).limit(1000);
      if (error) throw error;
      return (data || []) as unknown as CashBuyer[];
    },
  });
}

export interface BuyerActivityItem {
  id: string;
  buyerId: string | null;
  kind: "interest" | "view" | "purchase";
  label: string;
  dealAddress: string | null;
  amount: number | null;
  at: string;
}

/** Real buyer activity: deal interests, deal views and Dispo sales in this workspace. */
export function useBuyerActivity(buyerId?: string | null) {
  const orgId = useCurrentOrganizationId();
  return useQuery({
    queryKey: ["buyer-activity", orgId, buyerId ?? "all"],
    enabled: !!orgId,
    queryFn: async (): Promise<BuyerActivityItem[]> => {
      const { data: deals, error: dErr } = await supabase
        .from("dispo_deals")
        .select("id, address, city, sold_to_buyer_id, sold_at, final_sale_price")
        .eq("organization_id", orgId!);
      if (dErr) throw dErr;
      const ids = (deals || []).map((d) => d.id);
      const addr = new Map((deals || []).map((d) => [d.id, [d.address, d.city].filter(Boolean).join(", ")]));
      const items: BuyerActivityItem[] = [];
      (deals || []).forEach((d) => {
        if (d.sold_to_buyer_id && d.sold_at && (!buyerId || d.sold_to_buyer_id === buyerId))
          items.push({ id: `sold-${d.id}`, buyerId: d.sold_to_buyer_id, kind: "purchase", label: "Bought deal", dealAddress: addr.get(d.id) || null, amount: d.final_sale_price != null ? Number(d.final_sale_price) : null, at: d.sold_at });
      });
      if (ids.length) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let iq: any = supabase.from("deal_interests").select("*").in("deal_id", ids).order("created_at", { ascending: false }).limit(200);
        if (buyerId) iq = iq.eq("buyer_id", buyerId);
        const { data: ints } = await iq;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (ints || []).forEach((r: any) =>
          items.push({ id: `int-${r.id}`, buyerId: r.buyer_id ?? null, kind: "interest", label: r.interest_type ? `Interest: ${String(r.interest_type).replace(/_/g, " ")}` : "Showed interest", dealAddress: addr.get(r.deal_id) || null, amount: r.offer_amount != null ? Number(r.offer_amount) : null, at: r.created_at }),
        );
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let vq: any = supabase.from("deal_views").select("*").in("deal_id", ids).order("viewed_at", { ascending: false }).limit(200);
        if (buyerId) vq = vq.eq("buyer_id", buyerId);
        const { data: views } = await vq;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (views || []).forEach((r: any) => items.push({ id: `view-${r.id}`, buyerId: r.buyer_id ?? null, kind: "view", label: "Viewed deal", dealAddress: addr.get(r.deal_id) || null, amount: null, at: r.viewed_at }));
      }
      return items.sort((a, b) => b.at.localeCompare(a.at));
    },
  });
}
