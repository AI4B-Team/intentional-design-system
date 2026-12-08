import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { InfoTooltip } from "./InfoTooltip";
import { useMarketSnapshots, latestByLocation, marketLabel, type MarketSnapshot } from "@/hooks/useMarketSnapshots";

type Row = { label: string; raw: (m: MarketSnapshot) => number | null; fmt: (v: number) => string; higherIsBetter?: boolean };
const money = (v: number) => `$${Math.round(v).toLocaleString()}`;
const pct = (v: number) => `${v.toLocaleString()}%`;
const n = (v: number) => v.toLocaleString();
const val = (x: unknown) => (x == null ? null : Number(x));

const ROWS: Row[] = [
  { label: "Median Sale Price", raw: (m) => val(m.median_sale_price), fmt: money },
  { label: "Median $/Sq Ft", raw: (m) => val(m.median_price_per_sqft), fmt: money },
  { label: "1-Year Price Change", raw: (m) => val(m.price_change_1y_pct), fmt: pct, higherIsBetter: true },
  { label: "Total Sales", raw: (m) => val(m.total_sales), fmt: n, higherIsBetter: true },
  { label: "Active Listings", raw: (m) => val(m.active_listings), fmt: n },
  { label: "Median Days On Market", raw: (m) => val(m.median_dom), fmt: n, higherIsBetter: false },
  { label: "Months Of Inventory", raw: (m) => val(m.months_of_inventory), fmt: n },
  { label: "Median Rent", raw: (m) => val(m.median_rent), fmt: money, higherIsBetter: true },
  { label: "Gross Yield", raw: (m) => val(m.gross_yield_pct), fmt: pct, higherIsBetter: true },
  { label: "Cap Rate Estimate", raw: (m) => val(m.cap_rate_estimate), fmt: pct, higherIsBetter: true },
];

/** Side-by-side comparison of saved market_data snapshots (latest per area). */
export function MarketCompareTab() {
  const { data: rows = [], isLoading } = useMarketSnapshots();
  const markets = useMemo(() => latestByLocation(rows), [rows]);
  const [selected, setSelected] = useState<string[]>([]);
  const chosen = selected.map((id) => markets.find((m) => m.id === id)).filter(Boolean) as MarketSnapshot[];
  const available = markets.filter((m) => !selected.includes(m.id));

  if (isLoading) return <p className="text-small text-muted-foreground">Loading market data…</p>;
  if (markets.length === 0) {
    return (
      <Card className="p-8 text-center space-y-2">
        <p className="font-medium">No market data saved yet</p>
        <p className="text-small text-muted-foreground">Comparisons use saved market data for your areas. Connect a market data provider to start.</p>
        <Button asChild variant="outline" size="sm"><Link to="/settings/integrations">Open Integrations</Link></Button>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <h3 className="font-semibold">Compare Markets</h3>
        <InfoTooltip text="Select up to 4 saved areas to compare their latest market data. The best value in each row is highlighted." />
      </div>
      <div className="flex flex-wrap gap-2">
        {chosen.map((m) => (
          <Button key={m.id} variant="secondary" size="sm" onClick={() => setSelected((s) => s.filter((x) => x !== m.id))}>
            {marketLabel(m)} <X className="h-3 w-3 ml-1" />
          </Button>
        ))}
        {selected.length < 4 &&
          available.slice(0, 12).map((m) => (
            <Button key={m.id} variant="outline" size="sm" onClick={() => setSelected((s) => [...s, m.id])}>
              <Plus className="h-3 w-3 mr-1" /> {marketLabel(m)}
            </Button>
          ))}
      </div>
      {chosen.length === 0 ? (
        <p className="text-small text-muted-foreground">Add areas above to compare them.</p>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-small">
            <thead>
              <tr className="border-b">
                <th className="text-left p-3 font-medium text-muted-foreground">Metric</th>
                {chosen.map((m) => (
                  <th key={m.id} className="text-right p-3 font-medium">
                    {marketLabel(m)}
                    <div className="text-tiny font-normal text-muted-foreground">{m.data_date ?? "—"}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => {
                const vals = chosen.map(r.raw);
                const known = vals.filter((v): v is number => v != null);
                const best = r.higherIsBetter == null || known.length < 2 ? null : r.higherIsBetter ? Math.max(...known) : Math.min(...known);
                return (
                  <tr key={r.label} className="border-b last:border-0">
                    <td className="p-3 text-muted-foreground">{r.label}</td>
                    {vals.map((v, i) => (
                      <td key={chosen[i].id} className={cn("p-3 text-right tabular-nums", v != null && v === best && "font-semibold text-success")}>
                        {v == null ? "—" : r.fmt(v)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
