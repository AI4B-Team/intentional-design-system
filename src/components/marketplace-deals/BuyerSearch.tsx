import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Users } from "lucide-react";
import { useOrgCashBuyers, buyerName, type CashBuyer } from "@/hooks/useDealData";
import { matchBuyBox } from "@/lib/dealMatching";
import { fmtMoney } from "@/hooks/useMarketplaceDeals";

interface BuyerSearchProps {
  subjectAddress: string;
  subjectCity: string;
  subjectState: string;
  subjectPrice: number | null;
  subjectArv: number | null;
  subjectZip?: string;
  subjectPropertyType?: string;
}

/** Search the workspace's real buyers by location, price range, property type and buy-box fit. */
export function BuyerSearch({ subjectCity, subjectState, subjectPrice, subjectArv, subjectZip, subjectPropertyType }: BuyerSearchProps) {
  const { data: buyers = [], isLoading } = useOrgCashBuyers();
  const [location, setLocation] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [type, setType] = useState("any");
  const [fit, setFit] = useState<"all" | "match">("all");

  const types = useMemo(() => [...new Set(buyers.flatMap((b) => b.property_types || []))].sort(), [buyers]);
  const subject = { city: subjectCity, state: subjectState, zip: subjectZip, price: subjectPrice, arv: subjectArv, propertyType: subjectPropertyType };

  const rows = useMemo(() => {
    const loc = location.trim().toLowerCase();
    const lo = minPrice ? Number(minPrice) : null;
    const hi = maxPrice ? Number(maxPrice) : null;
    return buyers
      .filter((b) => !loc || [...(b.markets || []), ...(b.zip_codes || [])].some((m) => m.toLowerCase().includes(loc)))
      .filter((b) => lo == null || b.max_price == null || b.max_price >= lo)
      .filter((b) => hi == null || b.min_price == null || b.min_price <= hi)
      .filter((b) => type === "any" || (b.property_types || []).includes(type))
      .map((b) => ({ b, m: matchBuyBox(b, subject) }))
      .filter(({ m }) => fit === "all" || m.score === 100)
      .sort((x, y) => (y.m.score ?? -1) - (x.m.score ?? -1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buyers, location, minPrice, maxPrice, type, fit, subjectCity, subjectState, subjectZip, subjectPrice, subjectArv, subjectPropertyType]);

  return (
    <Card className="p-6 space-y-4">
      <div className="flex items-center gap-2">
        <Users className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold">Buyer Search</h2>
        <Badge variant="secondary">{rows.length} Buyers</Badge>
      </div>
      <div className="grid gap-2 md:grid-cols-5">
        <Input placeholder="Market Or ZIP" value={location} onChange={(e) => setLocation(e.target.value)} />
        <Input placeholder="Min Price" inputMode="numeric" value={minPrice} onChange={(e) => setMinPrice(e.target.value.replace(/\D/g, ""))} />
        <Input placeholder="Max Price" inputMode="numeric" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value.replace(/\D/g, ""))} />
        <Select value={type} onValueChange={setType}>
          <SelectTrigger><SelectValue placeholder="Property Type" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Any Type</SelectItem>
            {types.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={fit} onValueChange={(v) => setFit(v as "all" | "match")}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Buyers</SelectItem>
            <SelectItem value="match">Full Buy Box Match</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading buyers…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center">No buyers match these filters.</p>
      ) : (
        <div className="divide-y">
          {rows.map(({ b, m }) => <BuyerRow key={b.id} b={b} score={m.score} explanation={m.explanation} />)}
        </div>
      )}
    </Card>
  );
}

function BuyerRow({ b, score, explanation }: { b: CashBuyer; score: number | null; explanation: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="font-medium truncate">{buyerName(b)}{b.company_name && b.full_name ? ` · ${b.company_name}` : ""}</p>
        <p className="text-xs text-muted-foreground truncate">
          {(b.markets || []).join(", ") || "Any market"} · {b.min_price != null || b.max_price != null ? `${fmtMoney(b.min_price)} – ${fmtMoney(b.max_price)}` : "Any price"}
        </p>
        <p className="text-xs text-muted-foreground">{explanation}</p>
      </div>
      {score != null && <Badge variant="outline" className="tabular-nums">{score}% Fit</Badge>}
    </div>
  );
}
