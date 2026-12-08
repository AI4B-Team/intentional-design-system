import { Card } from "@/components/ui/card";
import { DollarSign } from "lucide-react";
import { useRentComps } from "@/hooks/useDealData";
import { fmtMoney, fmtNum } from "@/hooks/useMarketplaceDeals";

/** Rental comps stored for the property (rent_comps). No estimates are invented. */
export function RentalCompsSection({ propertyId, subjectProperty }: { propertyId: string | null; subjectProperty: { address: string; sqft: number | null } }) {
  const { data = [], isLoading } = useRentComps(propertyId);
  const rents = data.map((r) => Number(r.rent_amount)).filter((n) => n > 0);
  const avg = rents.length ? Math.round(rents.reduce((a, b) => a + b, 0) / rents.length) : null;
  const perSqft = data.filter((r) => r.rent_amount && r.sqft).map((r) => Number(r.rent_amount) / Number(r.sqft));
  const avgPerSqft = perSqft.length ? perSqft.reduce((a, b) => a + b, 0) / perSqft.length : null;
  const subjectRent = avgPerSqft && subjectProperty.sqft ? Math.round(avgPerSqft * subjectProperty.sqft) : null;

  return (
    <Card className="p-6 space-y-4">
      <div className="flex items-center gap-2">
        <DollarSign className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold">Rental Comparables</h2>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="text-center p-4 bg-surface-secondary rounded-lg"><p className="text-2xl font-bold tabular-nums">{subjectRent ? `${fmtMoney(subjectRent)}/mo` : "—"}</p><p className="text-sm text-muted-foreground">Rent From Comps (Subject)</p></div>
        <div className="text-center p-4 bg-surface-secondary rounded-lg"><p className="text-2xl font-bold tabular-nums">{fmtMoney(avg)}</p><p className="text-sm text-muted-foreground">Avg. Rent Comp</p></div>
        <div className="text-center p-4 bg-surface-secondary rounded-lg"><p className="text-2xl font-bold tabular-nums">{avgPerSqft ? `$${avgPerSqft.toFixed(2)}` : "—"}</p><p className="text-sm text-muted-foreground">Avg. Rent/SqFt</p></div>
      </div>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading rental comps…</p>
      ) : data.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center">No rental comps saved for this property yet.</p>
      ) : (
        <div className="divide-y">
          {data.map((r) => (
            <div key={r.id} className="flex items-center justify-between py-3">
              <div className="min-w-0">
                <p className="font-medium truncate">{r.comp_address}</p>
                <p className="text-xs text-muted-foreground tabular-nums">{fmtNum(r.beds)} bd • {fmtNum(r.baths != null ? Number(r.baths) : null)} ba • {fmtNum(r.sqft)} sqft • {r.distance_miles != null ? `${r.distance_miles} mi` : "—"}</p>
              </div>
              <p className="font-bold tabular-nums">{r.rent_amount ? `${fmtMoney(Number(r.rent_amount))}/mo` : "—"}</p>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
