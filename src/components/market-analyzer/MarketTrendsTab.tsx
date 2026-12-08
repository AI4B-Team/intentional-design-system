import * as React from "react";
import { Link } from "react-router-dom";
import { LineChart as LineIcon, MapPin, Search } from "lucide-react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMarketSnapshots, matchesLocation, marketLabel, type MarketSnapshot } from "@/hooks/useMarketSnapshots";

const money = (v: number | null | undefined) => (v == null ? "—" : `$${Math.round(Number(v)).toLocaleString()}`);
const num = (v: number | null | undefined, suffix = "") => (v == null ? "—" : `${Number(v).toLocaleString()}${suffix}`);

const METRICS: { label: string; get: (m: MarketSnapshot) => string }[] = [
  { label: "Median Sale Price", get: (m) => money(m.median_sale_price) },
  { label: "Median $/Sq Ft", get: (m) => money(m.median_price_per_sqft) },
  { label: "1-Year Price Change", get: (m) => num(m.price_change_1y_pct, "%") },
  { label: "Total Sales", get: (m) => num(m.total_sales) },
  { label: "Active Listings", get: (m) => num(m.active_listings) },
  { label: "Months Of Inventory", get: (m) => num(m.months_of_inventory) },
  { label: "Median Days On Market", get: (m) => num(m.median_dom) },
  { label: "List-To-Sale Ratio", get: (m) => num(m.list_to_sale_ratio, "%") },
  { label: "Median Rent", get: (m) => money(m.median_rent) },
  { label: "Vacancy Rate", get: (m) => num(m.vacancy_rate, "%") },
  { label: "Gross Yield", get: (m) => num(m.gross_yield_pct, "%") },
  { label: "Cap Rate Estimate", get: (m) => num(m.cap_rate_estimate, "%") },
];

/** Market trends from saved market_data snapshots only. */
export function MarketTrendsTab() {
  const { data: rows = [], isLoading } = useMarketSnapshots();
  const [location, setLocation] = React.useState("");
  const [query, setQuery] = React.useState("");

  const matches = React.useMemo(() => rows.filter((r) => matchesLocation(r, query)), [rows, query]);
  const latest = matches[0];
  const history = React.useMemo(
    () =>
      matches
        .filter((m) => m.median_sale_price != null && m.data_date)
        .map((m) => ({ date: m.data_date as string, price: Number(m.median_sale_price) }))
        .reverse(),
    [matches],
  );
  const knownLocations = React.useMemo(() => [...new Set(rows.map(marketLabel))].slice(0, 12), [rows]);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-lg bg-gradient-to-br from-primary to-primary/70 flex items-center justify-center">
          <LineIcon className="h-5 w-5 text-primary-foreground" />
        </div>
        <div>
          <h2 className="text-h3 font-bold text-foreground">Market Trends</h2>
          <p className="text-small text-muted-foreground">Saved market data for your areas</p>
        </div>
      </div>

      <Card className="p-4">
        <form
          className="flex flex-col md:flex-row gap-4 md:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(location);
          }}
        >
          <div className="flex-1">
            <Label htmlFor="location" className="text-small">Location</Label>
            <div className="relative mt-1">
              <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input id="location" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="City, county or ZIP" className="pl-9" />
            </div>
          </div>
          <Button type="submit" disabled={!location.trim()}>
            <Search className="h-4 w-4 mr-2" />
            Show Trends
          </Button>
        </form>
        {knownLocations.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-3">
            {knownLocations.map((l) => (
              <Button key={l} variant="outline" size="sm" onClick={() => { setLocation(l); setQuery(l); }}>{l}</Button>
            ))}
          </div>
        )}
      </Card>

      {isLoading ? (
        <p className="text-small text-muted-foreground">Loading market data…</p>
      ) : rows.length === 0 ? (
        <Card className="p-8 text-center space-y-2">
          <p className="font-medium">No market data saved yet</p>
          <p className="text-small text-muted-foreground">Market trends appear here once market data is saved for an area. Connect a market data provider to start.</p>
          <Button asChild variant="outline" size="sm"><Link to="/settings/integrations">Open Integrations</Link></Button>
        </Card>
      ) : !query ? (
        <p className="text-small text-muted-foreground">Pick an area above to see its trends.</p>
      ) : !latest ? (
        <Card className="p-8 text-center text-small text-muted-foreground">No market data saved for “{query}”.</Card>
      ) : (
        <>
          <p className="text-small text-muted-foreground">
            {marketLabel(latest)} · As of {latest.data_date ?? "—"}{latest.data_source ? ` · Source: ${latest.data_source}` : ""}
          </p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {METRICS.map((m) => (
              <Card key={m.label} className="p-4">
                <p className="text-tiny text-muted-foreground">{m.label}</p>
                <p className="text-lg font-semibold tabular-nums">{m.get(latest)}</p>
              </Card>
            ))}
          </div>
          <Card className="p-4">
            <h3 className="font-semibold mb-3">Median Sale Price Over Time</h3>
            {history.length < 2 ? (
              <p className="text-small text-muted-foreground">Not enough saved snapshots to chart a trend yet.</p>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={history}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis dataKey="date" fontSize={11} />
                    <YAxis fontSize={11} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} />
                    <Tooltip formatter={(v: number) => money(v)} />
                    <Line type="monotone" dataKey="price" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
