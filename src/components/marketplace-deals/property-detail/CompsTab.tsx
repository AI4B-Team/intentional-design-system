import { ComparableSalesSection } from "@/components/marketplace-deals/ComparableSalesSection";
import { RentalCompsSection } from "./RentalCompsSection";
import { PropertySummaryHeader } from "./PropertySummaryHeader";
import type { MarketplaceDeal } from "@/hooks/useMarketplaceDeals";

interface CompsTabProps {
  deal: MarketplaceDeal;
  viewMode: "flip" | "hold";
}

export function CompsTab({ deal, viewMode }: CompsTabProps) {
  if (viewMode === "hold") {
    return (
      <div className="space-y-6">
        <RentalCompsSection propertyId={deal.propertyId} subjectProperty={{ address: deal.address, sqft: deal.sqft }} />
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <PropertySummaryHeader deal={deal} viewMode={viewMode} />
      <ComparableSalesSection
        subjectProperty={{
          propertyId: deal.propertyId,
          address: deal.address, city: deal.city, state: deal.state, zip: deal.zip,
          beds: deal.beds, baths: deal.baths, sqft: deal.sqft, price: deal.price, arv: deal.arv,
          latitude: deal.lat, longitude: deal.lng,
        }}
      />
    </div>
  );
}
