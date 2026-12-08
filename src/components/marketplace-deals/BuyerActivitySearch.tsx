import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Activity } from "lucide-react";
import { useBuyerActivity, useOrgCashBuyers, buyerName } from "@/hooks/useDealData";
import { fmtMoney } from "@/hooks/useMarketplaceDeals";

interface BuyerActivitySearchProps {
  subjectAddress: string;
  subjectCity: string;
  subjectState: string;
  subjectPrice: number | null;
}

/** Recorded buyer activity in this workspace: deal views, interest/offers and Dispo purchases. */
export function BuyerActivitySearch({ subjectCity }: BuyerActivitySearchProps) {
  const { data: items = [], isLoading } = useBuyerActivity();
  const { data: buyers = [] } = useOrgCashBuyers();
  const names = useMemo(() => new Map(buyers.map((b) => [b.id, buyerName(b)])), [buyers]);
  const city = subjectCity?.toLowerCase();
  const sorted = useMemo(
    () => [...items].sort((a, b) => Number(!!city && (b.dealAddress || "").toLowerCase().includes(city)) - Number(!!city && (a.dealAddress || "").toLowerCase().includes(city))),
    [items, city],
  );

  return (
    <Card className="p-6 space-y-4">
      <div className="flex items-center gap-2">
        <Activity className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold">Buyer Activity</h2>
        <Badge variant="secondary">{items.length}</Badge>
      </div>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading activity…</p>
      ) : sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center">No buyer activity recorded yet. Views, interest and purchases on your Dispo deals show up here.</p>
      ) : (
        <div className="divide-y">
          {sorted.map((i) => (
            <div key={i.id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-medium truncate">{(i.buyerId && names.get(i.buyerId)) || "Guest"} — {i.label}</p>
                <p className="text-xs text-muted-foreground truncate">{i.dealAddress || "—"} · {new Date(i.at).toLocaleDateString()}</p>
              </div>
              {i.amount != null && <span className="font-semibold tabular-nums">{fmtMoney(i.amount)}</span>}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
