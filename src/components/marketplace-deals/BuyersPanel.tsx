import React, { useState, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ChevronDown,
  ChevronUp,
  Users,
  Home,
  Building2,
  Phone,
  Mail,
  Star,
  MapPin,
  Send,
  MessageCircle,
  UserPlus,
  MoreHorizontal,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useNavigate } from "react-router-dom";
import { AIMessageTemplatesDialog } from "./AIMessageTemplatesDialog";
import { BuyerProfileModal } from "./BuyerProfileModal";
import { useOrgCashBuyers, buyerName, buyerType } from "@/hooks/useDealData";

interface Buyer {
  id: string;
  name: string;
  company?: string;
  phone?: string;
  email: string;
  buyerType: "flipper" | "landlord";
  rating?: number;
  dealsCompleted?: number;
  preferredAreas?: string[];
  maxPrice?: number;
  isVerified?: boolean;
  minPrice?: number;
  avgCloseTime?: number;
  fundingType?: string;
  propertyTypes?: string[];
  lastActive?: string;
  memberSince?: string;
  notes?: string;
}

interface BuyersPanelProps {
  viewMode: "flip" | "hold" | "buyers";
  onShowOnMap?: () => void;
  propertyAddress?: string;
}


export function BuyersPanel({ viewMode, onShowOnMap, propertyAddress }: BuyersPanelProps) {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false); // Default closed
  
  // AI Template Dialog state
  const [aiDialogOpen, setAiDialogOpen] = useState(false);
  const [selectedBuyer, setSelectedBuyer] = useState<Buyer | null>(null);
  const [messageType, setMessageType] = useState<"email" | "sms">("email");
  
  // Profile Modal state
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileBuyer, setProfileBuyer] = useState<Buyer | null>(null);
  
  // Default filter based on view mode
  const defaultFilter = viewMode === "flip" ? "flippers" : viewMode === "hold" ? "landlords" : "all";
  const [buyerFilter, setBuyerFilter] = useState<"all" | "flippers" | "landlords">(defaultFilter);
  
  // Sync filter when viewMode changes from parent
  useEffect(() => {
    const newFilter = viewMode === "flip" ? "flippers" : viewMode === "hold" ? "landlords" : "all";
    setBuyerFilter(newFilter);
  }, [viewMode]);
  
  // Get the display label for the badge
  const getBuyerTypeLabel = () => {
    if (buyerFilter === "flippers") return "Flippers";
    if (buyerFilter === "landlords") return "Landlords";
    return "All Buyers";
  };

  const { data: rows = [], isLoading: buyersLoading } = useOrgCashBuyers();
  const realBuyers = rows.map((b) => ({
    id: b.id,
    name: buyerName(b),
    company: b.company_name || undefined,
    phone: b.phone || undefined,
    email: b.email || "",
    buyerType: buyerType(b),
    rating: b.buyer_rating ?? undefined,
    dealsCompleted: b.deals_purchased ?? undefined,
    preferredAreas: [...(b.markets || []), ...(b.zip_codes || [])],
    maxPrice: b.max_price ?? undefined,
    minPrice: b.min_price ?? undefined,
    isVerified: !!b.is_verified,
    avgCloseTime: b.can_close_days ?? undefined,
    fundingType: b.funding_type || undefined,
    propertyTypes: b.property_types || undefined,
    lastActive: b.last_active_at ? new Date(b.last_active_at).toLocaleDateString() : undefined,
    memberSince: new Date(b.created_at).toLocaleDateString(undefined, { month: "long", year: "numeric" }),
    notes: b.notes || undefined,
  }));
  const filteredBuyers = realBuyers.filter((buyer) => {
    if (buyerFilter === "all") return true;
    if (buyerFilter === "flippers") return buyer.buyerType === "flipper";
    if (buyerFilter === "landlords") return buyer.buyerType === "landlord";
    return true;
  });

  const handleViewBuyer = (buyer: Buyer) => {
    setProfileBuyer(buyer);
    setProfileModalOpen(true);
  };

  const openAITemplates = (buyer: Buyer, type: "email" | "sms") => {
    setSelectedBuyer(buyer);
    setMessageType(type);
    setAiDialogOpen(true);
  };
  
  const handleProfileContact = (type: "call" | "sms" | "email") => {
    if (!profileBuyer) return;
    if (type === "call") {
      window.location.href = `tel:${profileBuyer.phone}`;
    } else if (type === "sms") {
      setProfileModalOpen(false);
      openAITemplates(profileBuyer, "sms");
    } else {
      setProfileModalOpen(false);
      openAITemplates(profileBuyer, "email");
    }
  };

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen} data-buyers-panel>
      <Card className="overflow-hidden border-success/50 bg-success/5">
        <CollapsibleTrigger asChild>
          <button className="w-full p-4 flex items-center justify-between bg-success/10 hover:bg-success/20 transition-colors rounded-t-lg">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              <span className="font-semibold">Buyers</span>
              <Badge variant="secondary" className="text-xs">
                {filteredBuyers.length} {getBuyerTypeLabel()}
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                  <Button variant="ghost" size="icon" className="h-7 w-7">
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => navigate("/dispo/buyers")}>
                    <UserPlus className="h-4 w-4 mr-2" />
                    Add Buyer
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate(`/dispo/campaigns/new?property=${encodeURIComponent(propertyAddress || "")}&buyerType=${buyerFilter}`)}>
                    <Send className="h-4 w-4 mr-2" />
                    Launch Campaign
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              {isOpen ? (
                <ChevronUp className="h-4 w-4 text-muted-foreground" />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              )}
            </div>
          </button>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <div className="px-4 pb-4">
            {/* Filter Toggle */}
            <div className="flex items-center justify-center gap-2 mb-3 pt-2">
              <div className="flex rounded-lg border border-border overflow-hidden">
                <button
                  onClick={() => setBuyerFilter("flippers")}
                  className={cn(
                    "px-3 py-1.5 text-xs font-medium transition-colors flex items-center gap-1.5",
                    buyerFilter === "flippers"
                      ? "bg-primary text-primary-foreground"
                      : "bg-background hover:bg-muted text-muted-foreground"
                  )}
                >
                  <Home className="h-3 w-3" />
                  Flippers
                </button>
                <button
                  onClick={() => setBuyerFilter("landlords")}
                  className={cn(
                    "px-3 py-1.5 text-xs font-medium transition-colors flex items-center gap-1.5 border-x border-border",
                    buyerFilter === "landlords"
                      ? "bg-primary text-primary-foreground"
                      : "bg-background hover:bg-muted text-muted-foreground"
                  )}
                >
                  <Building2 className="h-3 w-3" />
                  Landlords
                </button>
                <button
                  onClick={() => setBuyerFilter("all")}
                  className={cn(
                    "px-3 py-1.5 text-xs font-medium transition-colors flex items-center gap-1.5",
                    buyerFilter === "all"
                      ? "bg-primary text-primary-foreground"
                      : "bg-background hover:bg-muted text-muted-foreground"
                  )}
                >
                  <Users className="h-3 w-3" />
                  All
                </button>
              </div>
            </div>

            {/* Show on Map Button */}
            {onShowOnMap && (
              <Button
                variant="outline"
                size="sm"
                className="w-full mb-3 gap-2 text-xs"
                onClick={onShowOnMap}
              >
                <MapPin className="h-3.5 w-3.5" />
                View Buyers On Map
              </Button>
            )}

            {/* Buyers List - Scrollable */}
            <div className="max-h-[400px] overflow-y-auto pr-2 -mr-2 space-y-2">
              {buyersLoading && <p className="text-xs text-muted-foreground text-center py-4">Loading buyers…</p>}
              {!buyersLoading && filteredBuyers.length === 0 && (
                <p className="text-xs text-muted-foreground text-center py-4">No buyers in this workspace yet. Add buyers in Dispo.</p>
              )}
              {filteredBuyers.map((buyer) => (
                  <div
                    key={buyer.id}
                    className="p-3 rounded-lg border bg-card hover:bg-muted/50 transition-colors cursor-pointer"
                    onClick={() => handleViewBuyer(buyer)}
                  >
                    <div className="flex items-start justify-between mb-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm">{buyer.name}</span>
                        {buyer.isVerified && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-success text-success">
                            Verified
                          </Badge>
                        )}
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px] px-1.5 py-0",
                          buyer.buyerType === "flipper"
                            ? "border-primary text-primary bg-primary/10"
                            : "border-warning text-warning bg-warning/10"
                        )}
                      >
                        {buyer.buyerType === "flipper" ? "Flipper" : "Landlord"}
                      </Badge>
                    </div>

                    {buyer.company && (
                      <p className="text-xs text-muted-foreground mb-1">{buyer.company}</p>
                    )}

                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      {buyer.rating && (
                        <span className="flex items-center gap-0.5">
                          <Star className="h-3 w-3 text-warning fill-warning" />
                          {buyer.rating}
                        </span>
                      )}
                      {buyer.dealsCompleted && (
                        <span>{buyer.dealsCompleted} Deals</span>
                      )}
                      {buyer.maxPrice && (
                        <span>Max ${(buyer.maxPrice / 1000).toFixed(0)}k</span>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 mt-2 -mx-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 flex-1 text-xs gap-1 justify-center px-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          window.location.href = `tel:${buyer.phone}`;
                        }}
                      >
                        <Phone className="h-3 w-3" />
                        Call
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 flex-1 text-xs gap-1 justify-center px-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          openAITemplates(buyer, "sms");
                        }}
                      >
                        <MessageCircle className="h-3 w-3" />
                        SMS
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 flex-1 text-xs gap-1 justify-center px-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          openAITemplates(buyer, "email");
                        }}
                      >
                        <Mail className="h-3 w-3" />
                        Email
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 flex-1 text-xs gap-1 justify-center px-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleViewBuyer(buyer);
                        }}
                      >
                        <Users className="h-3 w-3" />
                        Profile
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
          </div>
        </CollapsibleContent>
      </Card>

      {/* Buyer Profile Modal */}
      <BuyerProfileModal
        open={profileModalOpen}
        onOpenChange={setProfileModalOpen}
        buyer={profileBuyer}
        onContact={handleProfileContact}
      />

      {/* AI Message Templates Dialog */}
      {selectedBuyer && (
        <AIMessageTemplatesDialog
          open={aiDialogOpen}
          onOpenChange={(open) => {
            setAiDialogOpen(open);
            if (!open) setSelectedBuyer(null);
          }}
          buyerName={selectedBuyer.name}
          buyerEmail={selectedBuyer.email}
          buyerPhone={selectedBuyer.phone}
          buyerType={selectedBuyer.buyerType}
          propertyAddress={propertyAddress || ""}
          messageType={messageType}
        />
      )}
    </Collapsible>
  );
}
