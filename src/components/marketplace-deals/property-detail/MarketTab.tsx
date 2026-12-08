import { Card } from "@/components/ui/card";
import { Activity } from "lucide-react";
import type { MarketplaceDeal } from "@/hooks/useMarketplaceDeals";
import { fmtMoney, fmtNum } from "@/hooks/useMarketplaceDeals";
import { useMarketSnapshot } from "@/hooks/useDealData";
import { PropertySummaryHeader } from "./PropertySummaryHeader";

interface MarketTabProps {
  deal: MarketplaceDeal;
  viewMode: "flip" | "hold";
}

const pct = (v: unknown) => (v == null ? "—" : `${Number(v).toFixed(1)}%`);

/** Market metrics from stored market_data rows for the deal's ZIP (or city). */
export function MarketTab({ deal, viewMode }: MarketTabProps) {
  const { data = [], isLoading } = useMarketSnapshot({ zip: deal.zip, city: deal.city, state: deal.state });
  const m = data[0];
  const sale = [
    ["Median Sale Price", fmtMoney(m?.median_sale_price != null ? Number(m.median_sale_price) : null)],
    ["1-Year Price Change", pct(m?.price_change_1y_pct)],
    ["Median Days On Market", fmtNum(m?.median_dom)],
    ["Active Listings", fmtNum(m?.active_listings)],
    ["Months Of Inventory", m?.months_of_inventory != null ? Number(m.months_of_inventory).toFixed(1) : "—"],
    ["List-To-Sale Ratio", pct(m?.list_to_sale_ratio)],
    ["Median $/SqFt", fmtMoney(m?.median_price_per_sqft != null ? Number(m.median_price_per_sqft) : null)],
    ["Closed Sales", fmtNum(m?.total_sales)],
  ];
  const rent = [
    ["Median Rent", fmtMoney(m?.median_rent != null ? Number(m.median_rent) : null)],
    ["Vacancy Rate", pct(m?.vacancy_rate)],
    ["Gross Yield", pct(m?.gross_yield_pct)],
    ["Cap Rate (Area)", pct(m?.cap_rate_estimate)],
    ["Rent/SqFt", m?.rent_per_sqft != null ? `$${Number(m.rent_per_sqft).toFixed(2)}` : "—"],
    ["Price-To-Rent", m?.price_to_rent_ratio != null ? Number(m.price_to_rent_ratio).toFixed(1) : "—"],
  ];
  const rows = viewMode === "hold" ? rent : sale;

  return (
    <div className="space-y-6">
      <PropertySummaryHeader deal={deal} viewMode={viewMode} />
      <Card className="p-6">
        <div className="flex items-center gap-2 mb-4">
          <Activity className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold">{viewMode === "hold" ? "Rental Market" : "Market"} — {deal.zip || deal.city || "—"}</h2>
        </div>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading market data…</p>
        ) : !m ? (
          <p className="text-sm text-muted-foreground py-6 text-center">No market data saved for this area yet.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {rows.map(([label, value]) => (
                <div key={label} className="p-4 bg-surface-secondary rounded-lg">
                  <p className="text-xl font-bold tabular-nums">{value}</p>
                  <p className="text-sm text-muted-foreground">{label}</p>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground mt-3">
              As of {m.data_date ? new Date(m.data_date).toLocaleDateString() : "—"}{m.data_source ? ` · Source: ${m.data_source}` : ""}
            </p>
          </>
        )}
      </Card>
    </div>
  );
}
