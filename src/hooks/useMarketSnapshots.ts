import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrganizationId } from "@/hooks/useOrganizationId";
import type { Tables } from "@/integrations/supabase/types";

export type MarketSnapshot = Tables<"market_data">;

/** All stored market_data snapshots for the workspace, newest first. No generated values. */
export function useMarketSnapshots() {
  const orgId = useCurrentOrganizationId();
  return useQuery({
    queryKey: ["market-snapshots", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("market_data")
        .select("*")
        .eq("organization_id", orgId!)
        .order("data_date", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data as MarketSnapshot[];
    },
  });
}

export const marketLabel = (m: MarketSnapshot) =>
  m.location_type === "zip" ? `${m.location_value}${m.city ? ` (${m.city}, ${m.state ?? ""})` : ""}` : [m.city || m.location_value, m.state].filter(Boolean).join(", ");

/** Latest snapshot per location. */
export function latestByLocation(rows: MarketSnapshot[]) {
  const map = new Map<string, MarketSnapshot>();
  for (const r of rows) {
    const k = `${r.location_type}:${r.location_value}`.toLowerCase();
    if (!map.has(k)) map.set(k, r);
  }
  return [...map.values()];
}

export function matchesLocation(m: MarketSnapshot, q: string) {
  const s = q.trim().toLowerCase();
  if (!s) return false;
  return [m.location_value, m.city, m.county, `${m.city ?? ""}, ${m.state ?? ""}`].some((v) => v && (v.toLowerCase().includes(s) || s.includes(v.toLowerCase())));
}
