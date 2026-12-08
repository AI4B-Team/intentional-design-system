import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { MapPin } from "lucide-react";
import type { MarketplaceDeal } from "@/hooks/useMarketplaceDeals";
import { fmtMoney } from "@/hooks/useMarketplaceDeals";
import { useOrgCashBuyers, useRentComps } from "@/hooks/useDealData";
import { matchBuyBox } from "@/lib/dealMatching";

interface PropertySummaryHeaderProps {
  deal: MarketplaceDeal;
  viewMode?: "flip" | "hold";
}

/** Median monthly rent from stored rent comps, or null. */
export function useMedianRent(propertyId: string | null) {
  const { data = [] } = useRentComps(propertyId);
  return useMemo(() => {
    const rents = data.map((r) => Number(r.rent_amount)).filter((n) => n > 0).sort((a, b) => a - b);
    if (!rents.length) return null;
    const m = Math.floor(rents.length / 2);
    return rents.length % 2 ? rents[m] : Math.round((rents[m - 1] + rents[m]) / 2);
  }, [data]);
}

/** Buyers whose saved buy box this deal fully meets. */
export function useFullMatchCount(deal: MarketplaceDeal) {
  const { data: buyers = [] } = useOrgCashBuyers();
  return useMemo(
    () => buyers.filter((b) => matchBuyBox(b, { ...deal }).score === 100).length,
    [buyers, deal],
  );
}

export function PropertySummaryHeader({ deal, viewMode = "flip" }: PropertySummaryHeaderProps) {
  const rent = useMedianRent(deal.propertyId);
  const matches = useFullMatchCount(deal);
  const spread = deal.arv != null && deal.price != null ? deal.arv - deal.price - (deal.repairEstimate || 0) : null;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-4 mb-1">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-muted-foreground uppercase tracking-wide">Price</span>
          <span className="text-3xl font-bold tabular-nums">{fmtMoney(deal.price)}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-muted-foreground uppercase tracking-wide">ARV</span>
          <span className="text-3xl font-bold text-success tabular-nums">{fmtMoney(deal.arv)}</span>
        </div>
        {viewMode === "hold" && (
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-muted-foreground uppercase tracking-wide">Rent</span>
            <span className="text-3xl font-bold text-primary tabular-nums">{rent != null ? `${fmtMoney(rent)}/mo` : "—"}</span>
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          <span className="text-sm font-medium text-muted-foreground uppercase tracking-wide">Spread</span>
          <span className="text-xl font-semibold tabular-nums">{fmtMoney(spread)}</span>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 mb-2">
        <Badge variant="outline" className="rounded-lg px-3 py-1 text-xs font-medium">
          {matches} {matches === 1 ? "Buyer Matches" : "Buyers Match"}
        </Badge>
        {deal.arvPercent != null && (
          <Badge variant="outline" className="rounded-lg px-3 py-1 text-xs font-medium">{deal.arvPercent}% Of ARV</Badge>
        )}
      </div>

      <p className="flex items-center gap-2 text-lg text-muted-foreground">
        <MapPin className="h-5 w-5" />
        {[deal.address, deal.city, `${deal.state} ${deal.zip}`.trim()].filter(Boolean).join(", ")}
      </p>
    </div>
  );
}
