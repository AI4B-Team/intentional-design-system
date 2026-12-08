import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Users, Check, X, Phone, Mail } from "lucide-react";
import { cn } from "@/lib/utils";
import { useOrgCashBuyers, buyerName } from "@/hooks/useDealData";
import { matchBuyBox } from "@/lib/dealMatching";

interface TCAIBuyerMatchingProps {
  propertyAddress: string;
  askingPrice: number | null;
  arv: number | null;
  propertyType: string;
  market: string;
  zip?: string;
  className?: string;
}

/**
 * Buyer matching computed from each real buyer's saved buy box against this property.
 * Score = share of the buyer's stated criteria this deal meets; every check is shown.
 */
export function TCAIBuyerMatching({ askingPrice, arv, propertyType, market, zip, className }: TCAIBuyerMatchingProps) {
  const { data: buyers = [], isLoading } = useOrgCashBuyers();
  const [showAll, setShowAll] = useState(false);
  const [city, state] = (market || "").split(",").map((s) => s.trim());

  const matches = useMemo(
    () =>
      buyers
        .map((b) => ({ b, m: matchBuyBox(b, { city, state, zip, propertyType, price: askingPrice, arv }) }))
        .filter(({ m }) => m.score != null && m.score > 0)
        .sort((x, y) => (y.m.score ?? 0) - (x.m.score ?? 0)),
    [buyers, city, state, zip, propertyType, askingPrice, arv],
  );
  const shown = showAll ? matches : matches.slice(0, 4);

  return (
    <Card className={cn("p-4", className)}>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
            <Users className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h3 className="font-semibold">Buyer Matching</h3>
            <p className="text-sm text-muted-foreground">
              {isLoading ? "Checking buy boxes…" : `${matches.filter((x) => x.m.score === 100).length} full matches · ${matches.length} partial or full`}
            </p>
          </div>
        </div>
      </div>

      {!isLoading && buyers.length === 0 && (
        <p className="text-sm text-muted-foreground py-4 text-center">
          No buyers yet. <Link to="/dispo/buyers" className="underline">Add buyers in Dispo</Link> with their buy box to see matches.
        </p>
      )}
      {!isLoading && buyers.length > 0 && matches.length === 0 && (
        <p className="text-sm text-muted-foreground py-4 text-center">No buyer's saved buy box fits this deal.</p>
      )}

      <div className="space-y-2">
        {shown.map(({ b, m }) => (
          <div key={b.id} className="p-3 rounded-lg border">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium truncate">{buyerName(b)}</p>
                <p className="text-xs text-muted-foreground">{m.explanation}</p>
              </div>
              <div className="flex items-center gap-1">
                <Badge variant="outline" className="tabular-nums">{m.score}%</Badge>
                {b.phone && <Button asChild variant="ghost" size="icon" className="h-7 w-7" aria-label="Call"><a href={`tel:${b.phone}`}><Phone className="h-3.5 w-3.5" /></a></Button>}
                {b.email && <Button asChild variant="ghost" size="icon" className="h-7 w-7" aria-label="Email"><a href={`mailto:${b.email}`}><Mail className="h-3.5 w-3.5" /></a></Button>}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {m.checks.map((c) => (
                <span key={c.label} className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px]", c.passed ? "bg-success/10 text-success" : "bg-muted text-muted-foreground")}>
                  {c.passed ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                  {c.label}: {c.detail}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      {matches.length > 4 && (
        <Button variant="ghost" className="w-full mt-2" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show Fewer" : `View All ${matches.length} Matching Buyers`}
        </Button>
      )}
    </Card>
  );
}
