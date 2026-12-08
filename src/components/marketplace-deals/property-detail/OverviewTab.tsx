import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Bed, Bath, Ruler, Calendar, LandPlot, DollarSign, Wrench, Handshake } from "lucide-react";
import { DealRiskBar } from "@/components/marketplace-deals/DealRiskBar";
import type { MarketplaceDeal } from "@/hooks/useMarketplaceDeals";
import { fmtMoney, fmtNum } from "@/hooks/useMarketplaceDeals";
import { PropertySummaryHeader } from "./PropertySummaryHeader";

interface OverviewTabProps {
  deal: MarketplaceDeal;
  viewMode: "flip" | "hold";
  layoutMode: "detail" | "split";
}

export function OverviewTab({ deal, viewMode }: OverviewTabProps) {
  const ppsf = deal.price && deal.sqft ? Math.round(deal.price / deal.sqft) : null;
  const facts = [
    { icon: Bed, text: `${fmtNum(deal.beds)} Beds` },
    { icon: Bath, text: `${fmtNum(deal.baths)} Baths` },
    { icon: Ruler, text: `${fmtNum(deal.sqft)} SqFt` },
    { icon: Calendar, text: deal.yearBuilt ? `Built ${deal.yearBuilt}` : "Year Built —" },
    { icon: LandPlot, text: deal.lotSqft ? `${deal.lotSqft.toLocaleString()} SqFt Lot` : "Lot —" },
    { icon: DollarSign, text: ppsf ? `$${ppsf}/SqFt` : "$/SqFt —" },
    { icon: Wrench, text: `Repairs ${fmtMoney(deal.repairEstimate)}` },
    { icon: Handshake, text: `Assignment ${fmtMoney(deal.assignmentFee)}` },
  ];

  return (
    <div className="space-y-6">
      <PropertySummaryHeader deal={deal} viewMode={viewMode} />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {facts.map(({ icon: Icon, text }) => (
          <Card key={text} className="p-4 flex items-center gap-3">
            <Icon className="h-5 w-5 text-muted-foreground" />
            <span className="text-sm font-medium tabular-nums">{text}</span>
          </Card>
        ))}
      </div>

      {deal.arvPercent != null && (
        <Card className="p-4">
          <DealRiskBar arvPercent={deal.arvPercent} />
        </Card>
      )}

      {deal.tags.length > 0 && (
        <div>
          <p className="text-sm text-muted-foreground mb-3">Highlights</p>
          <div className="flex flex-wrap gap-2">
            {deal.tags.map((tag, i) => (
              <Badge key={i} variant="secondary">{tag}</Badge>
            ))}
          </div>
        </div>
      )}

      <div>
        <h2 className="text-xl font-semibold mb-4">About This Home</h2>
        <p className="text-muted-foreground leading-relaxed whitespace-pre-line">
          {deal.description || "No description has been added to this deal yet."}
        </p>
      </div>
    </div>
  );
}
