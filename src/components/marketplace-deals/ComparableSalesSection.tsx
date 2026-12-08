import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { TrendingUp, RefreshCw, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { CompMap } from "./CompMap";
import { useSubjectComps, type RealComp } from "@/hooks/useDealData";
import { arvFromComps } from "@/lib/dealMatching";
import { pullSoldComps, saveCompSearch, storeCompsForProperty } from "@/lib/attomComps";
import { fmtMoney, fmtNum } from "@/hooks/useMarketplaceDeals";

export interface CompsSubject {
  propertyId: string | null;
  address: string;
  city: string;
  state: string;
  zip: string;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  price: number | null;
  arv: number | null;
  latitude?: number | null;
  longitude?: number | null;
}

const INVESTOR = /reo|bank|foreclos|short|auction|distress/i;

/** Sold comps for a property, from stored comp rows (pulled from ATTOM). ARV only from selected real comps. */
export function ComparableSalesSection({ subjectProperty }: { subjectProperty: CompsSubject }) {
  const s = subjectProperty;
  const qc = useQueryClient();
  const { data: comps = [], isLoading } = useSubjectComps(s.propertyId, { sqft: s.sqft, beds: s.beds, baths: s.baths });
  const [compType, setCompType] = useState<"retail" | "investor">("retail");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pulling, setPulling] = useState(false);
  const [notConfigured, setNotConfigured] = useState(false);

  const shown = useMemo(
    () => comps.filter((c) => (compType === "investor" ? INVESTOR.test(c.saleType) : !INVESTOR.test(c.saleType))),
    [comps, compType],
  );
  const chosen = shown.filter((c) => selected.has(c.id));
  const arv = arvFromComps({ sqft: s.sqft }, (chosen.length ? chosen : []).map((c) => ({ salePrice: c.salePrice, sqft: c.sqft })));

  const pull = async () => {
    if (!s.propertyId) return;
    setPulling(true);
    try {
      const r = await pullSoldComps({ latitude: s.latitude, longitude: s.longitude, postalcode: s.zip || null });
      if (r.status === "not_configured") { setNotConfigured(true); return; }
      if (r.status === "error") { toast.error(`Couldn't pull comps: ${r.message}`); return; }
      const added = await storeCompsForProperty(s.propertyId, r.comps);
      await saveCompSearch({ subjectPropertyId: s.propertyId, address: s.address, city: s.city, state: s.state, zip: s.zip, params: { source: "attom" }, comps: r.comps });
      qc.invalidateQueries({ queryKey: ["subject-comps"] });
      toast(r.comps.length ? `${added} new comps saved (${r.comps.length} found)` : "No comps found nearby");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save comps");
    } finally {
      setPulling(false);
    }
  };

  const mapped = shown.filter((c) => c.lat != null && c.lng != null);

  return (
    <Card className="p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold">Comparable Sales</h2>
          <div className="flex items-center gap-1 ml-2 bg-muted rounded-lg p-0.5">
            {(["retail", "investor"] as const).map((t) => (
              <button key={t} onClick={() => setCompType(t)} className={`px-3 py-1 text-xs font-medium rounded-md ${compType === t ? "bg-background shadow-sm" : "text-muted-foreground"}`}>
                {t === "retail" ? "Retail Comps" : "Investor Comps"}
              </button>
            ))}
          </div>
        </div>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={pull} disabled={pulling || !s.propertyId} title={!s.propertyId ? "Link this deal to a property to pull comps" : undefined}>
          {pulling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Pull Comps
        </Button>
      </div>

      {notConfigured && (
        <div className="rounded-lg border p-4 text-sm flex items-center justify-between gap-3">
          <span>Connect ATTOM to pull comps.</span>
          <Button asChild size="sm"><Link to="/settings/integrations">Open Integrations</Link></Button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="ARV From Selected" value={arv ? fmtMoney(arv.arv) : "—"} />
        <Stat label="Avg. $/SqFt" value={arv?.avgPricePerSqft ? `$${arv.avgPricePerSqft}` : "—"} />
        <Stat label="Avg. Sale Price" value={arv ? fmtMoney(arv.avgSalePrice) : "—"} />
        <Stat label="Comps Selected" value={`${chosen.length} / ${shown.length}`} />
      </div>

      {s.latitude != null && s.longitude != null && mapped.length > 0 && (
        <div className="h-[260px] rounded-lg overflow-hidden">
          <CompMap
            subjectLat={s.latitude}
            subjectLng={s.longitude}
            subjectAddress={s.address}
            subjectPrice={s.price ?? 0}
            comps={mapped.map((c) => ({ id: c.id, address: c.address, beds: c.beds ?? 0, baths: c.baths ?? 0, sqft: c.sqft ?? 0, salePrice: c.salePrice ?? 0, distanceMiles: c.distanceMiles ?? 0, quality: c.quality, latitude: c.lat!, longitude: c.lng! }))}
          />
        </div>
      )}

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading comps…</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center">
          No comps found{s.propertyId ? ". Use Pull Comps to fetch recorded sales." : " — this deal isn't linked to a property yet."}
        </p>
      ) : (
        <div className="divide-y">
          {shown.map((c) => <CompRow key={c.id} c={c} checked={selected.has(c.id)} onToggle={() => setSelected((p) => { const n = new Set(p); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n; })} />)}
        </div>
      )}
      {arv && <p className="text-xs text-muted-foreground">ARV = average sold {arv.method === "price_per_sqft" ? "$/sqft × subject sqft" : "price"} across {arv.count} selected comps.</p>}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="text-center p-4 bg-surface-secondary rounded-lg">
      <p className="text-2xl font-bold tabular-nums">{value}</p>
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}

function CompRow({ c, checked, onToggle }: { c: RealComp; checked: boolean; onToggle: () => void }) {
  return (
    <label className="flex items-center gap-3 py-3 cursor-pointer">
      <Checkbox checked={checked} onCheckedChange={onToggle} />
      <div className="min-w-0 flex-1">
        <p className="font-medium truncate">{c.address}</p>
        <p className="text-xs text-muted-foreground tabular-nums">
          {fmtNum(c.beds)} bd • {fmtNum(c.baths)} ba • {fmtNum(c.sqft)} sqft • {c.distanceMiles != null ? `${c.distanceMiles} mi` : "—"} • {c.saleDate ? new Date(c.saleDate).toLocaleDateString() : "—"}
        </p>
      </div>
      {c.similarity != null && <Badge variant="outline">{c.similarity}% Match</Badge>}
      <div className="text-right">
        <p className="font-bold tabular-nums">{fmtMoney(c.salePrice)}</p>
        <p className="text-xs text-muted-foreground tabular-nums">{c.pricePerSqft ? `$${c.pricePerSqft}/sqft` : "—"}</p>
      </div>
    </label>
  );
}
