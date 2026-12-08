import * as React from "react";
import { useNavigate } from "react-router-dom";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Search,
  MapPin,
  Home,
  DollarSign,
  ArrowRight,
  Loader2,
  TrendingUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getPropertyByAddress } from "@/lib/attom";
import { pullSoldComps, saveCompSearch } from "@/lib/attomComps";
import { arvFromComps } from "@/lib/dealMatching";
import { Link } from "react-router-dom";

interface QuickARVModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreateFullAnalysis?: (address: string, arv: number) => void;
}

interface CompResult {
  address: string;
  salePrice: number;
  saleDate: string;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  distance: number | null;
  pricePerSqft: number | null;
}

interface ARVResult {
  arvLow: number;
  arvMid: number;
  arvHigh: number;
  avgPricePerSqft: number | null;
  comps: CompResult[];
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

export function QuickARVModal({ open, onOpenChange, onCreateFullAnalysis }: QuickARVModalProps) {
  const navigate = useNavigate();
  const [isSearching, setIsSearching] = React.useState(false);
  const [result, setResult] = React.useState<ARVResult | null>(null);

  const [formData, setFormData] = React.useState({
    address: "",
    beds: "",
    baths: "",
    sqft: "",
  });

  const [notice, setNotice] = React.useState<string | null>(null);

  // Real lookup: subject from ATTOM, recorded sales nearby, ARV from those sales only.
  const handleSearch = async () => {
    if (!formData.address) return;
    setIsSearching(true);
    setResult(null);
    setNotice(null);
    try {
      const [street, ...rest] = formData.address.split(",");
      const tail = rest.join(",").trim();
      const zip = tail.match(/\b\d{5}\b/)?.[0] || "";
      const prop = await getPropertyByAddress(street.trim(), tail, "", "");
      if ((prop as { error?: string }).error?.includes("not configured")) { setNotice("not_configured"); return; }
      const lat = prop.success ? prop.data?.latitude : null;
      const lng = prop.success ? prop.data?.longitude : null;
      if (lat == null && !zip) { setNotice("We couldn't locate that address. Include city, state and ZIP."); return; }
      const pull = await pullSoldComps({ latitude: lat, longitude: lng, postalcode: zip || null, radius: 1, months: 6 });
      if (pull.status === "not_configured") { setNotice("not_configured"); return; }
      if (pull.status === "error") { setNotice(pull.message); return; }
      const comps: CompResult[] = pull.comps
        .filter((c) => c.sale_price && c.sale_price > 0)
        .slice(0, 10)
        .map((c) => ({
          address: c.address || "—", salePrice: c.sale_price as number, saleDate: c.sale_date || "",
          beds: c.beds, baths: c.baths, sqft: c.sqft, distance: c.distance_miles,
          pricePerSqft: c.sqft ? Math.round((c.sale_price as number) / c.sqft) : null,
        }));
      const subjectSqft = Number(formData.sqft) || (prop.success ? prop.data?.sqft ?? null : null);
      const arv = arvFromComps({ sqft: subjectSqft }, comps.map((c) => ({ salePrice: c.salePrice, sqft: c.sqft })));
      if (!arv) { setNotice("No comps found for this address."); return; }
      const ppsf = comps.map((c) => c.pricePerSqft).filter((n): n is number => n != null);
      const useSqft = arv.method === "price_per_sqft" && subjectSqft && ppsf.length;
      const prices = comps.map((c) => c.salePrice);
      setResult({
        arvLow: useSqft ? Math.round(Math.min(...ppsf) * subjectSqft!) : Math.min(...prices),
        arvMid: arv.arv,
        arvHigh: useSqft ? Math.round(Math.max(...ppsf) * subjectSqft!) : Math.max(...prices),
        avgPricePerSqft: arv.avgPricePerSqft,
        comps,
      });
      await saveCompSearch({ address: formData.address, city: "", state: "", zip, params: { ...formData }, comps: pull.comps });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Comps lookup failed");
    } finally {
      setIsSearching(false);
    }
  };

  const handleCreateAnalysis = () => {
    if (result && onCreateFullAnalysis) {
      onCreateFullAnalysis(formData.address, result.arvMid);
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-primary" />
            Quick ARV Lookup
          </DialogTitle>
        </DialogHeader>

        <p className="text-small text-muted-foreground mb-4">
          Get a fast comp-based value estimate for any property.
        </p>

        {/* Search Form */}
        <div className="space-y-4">
          <div>
            <Label htmlFor="arv-address">Address</Label>
            <div className="relative mt-1">
              <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="arv-address"
                className="pl-9"
                placeholder="Enter property address..."
                value={formData.address}
                onChange={(e) => setFormData((prev) => ({ ...prev, address: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label htmlFor="arv-beds">Beds</Label>
              <Input
                id="arv-beds"
                type="number"
                value={formData.beds}
                onChange={(e) => setFormData((prev) => ({ ...prev, beds: e.target.value }))}
                placeholder="3"
              />
            </div>
            <div>
              <Label htmlFor="arv-baths">Baths</Label>
              <Input
                id="arv-baths"
                type="number"
                step="0.5"
                value={formData.baths}
                onChange={(e) => setFormData((prev) => ({ ...prev, baths: e.target.value }))}
                placeholder="2"
              />
            </div>
            <div>
              <Label htmlFor="arv-sqft">SqFt</Label>
              <Input
                id="arv-sqft"
                type="number"
                value={formData.sqft}
                onChange={(e) => setFormData((prev) => ({ ...prev, sqft: e.target.value }))}
                placeholder="1800"
              />
            </div>
          </div>

          <Button
            onClick={handleSearch}
            disabled={!formData.address || isSearching}
            className="w-full"
          >
            {isSearching ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Finding Comps...
              </>
            ) : (
              <>
                <Search className="h-4 w-4 mr-2" />
                Find Comps
              </>
            )}
          </Button>
        </div>

        {notice && (
          <Card className="mt-6 p-4 text-center text-small text-muted-foreground">
            {notice === "not_configured" ? (
              <>Connect ATTOM to pull comps. <Link to="/settings/integrations" className="text-primary underline">Open Integrations</Link></>
            ) : notice}
          </Card>
        )}

        {/* Results */}
        {result && (
          <div className="mt-6 space-y-4">
            {/* ARV Range */}
            <Card className="p-4 bg-gradient-to-br from-primary/5 to-primary/10 border-primary/20">
              <div className="text-center">
                <div className="text-small text-muted-foreground mb-2">Estimated ARV Range</div>
                <div className="flex items-center justify-center gap-4">
                  <div className="text-small text-muted-foreground">
                    {formatCurrency(result.arvLow)}
                  </div>
                  <div className="text-2xl font-bold text-primary">
                    {formatCurrency(result.arvMid)}
                  </div>
                  <div className="text-small text-muted-foreground">
                    {formatCurrency(result.arvHigh)}
                  </div>
                </div>
                <div className="text-tiny text-muted-foreground mt-2">
                  {result.avgPricePerSqft != null ? `Avg $${result.avgPricePerSqft}/sqft · ` : ""}Based on {result.comps.length} recorded sales
                </div>
              </div>
            </Card>

            {/* Comps List */}
            <div>
              <h4 className="text-small font-medium mb-3">Comparable Sales</h4>
              <div className="space-y-2">
                {result.comps.map((comp, i) => (
                  <Card key={i} className="p-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-full bg-surface-secondary flex items-center justify-center text-small font-medium">
                          {i + 1}
                        </div>
                        <div>
                          <div className="text-small font-medium">{comp.address}</div>
                          <div className="text-tiny text-muted-foreground">
                            {comp.beds ?? "—"}bd/{comp.baths ?? "—"}ba · {comp.sqft != null ? comp.sqft.toLocaleString() : "—"} sqft{comp.distance != null ? ` · ${comp.distance} mi away` : ""}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-small font-semibold text-primary">
                          {formatCurrency(comp.salePrice)}
                        </div>
                        <div className="text-tiny text-muted-foreground">
                          {comp.pricePerSqft != null ? `$${comp.pricePerSqft}/sqft` : "—"}
                        </div>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </div>

            {/* Create Analysis Button */}
            <Button onClick={handleCreateAnalysis} variant="secondary" className="w-full">
              Create Full Analysis
              <ArrowRight className="h-4 w-4 ml-2" />
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
