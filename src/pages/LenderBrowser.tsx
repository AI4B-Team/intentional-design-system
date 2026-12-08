import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DashboardLayout, PageHeader } from "@/components/layout";
import {
  LenderFiltersPanel,
  LenderCard,
  type LenderFilters,
  type Lender,
} from "@/components/marketplace";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Search, Grid3X3, List, SlidersHorizontal } from "lucide-react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";

const mapLender = (r: any): Lender => ({
  id: r.id,
  name: r.company || r.name,
  logo: r.logo_url || undefined,
  type: r.lender_type,
  rating: null,
  reviewCount: null,
  rateRange: { min: r.rate_range_min, max: r.rate_range_max },
  maxLTV: r.max_ltv,
  fundingTime: r.typical_funding_days != null ? `${r.typical_funding_days} days` : null,
  minLoan: r.min_loan_amount,
  maxLoan: r.max_loan_amount,
  states: r.states_served || [],
  fundingDays: r.typical_funding_days,
} as Lender & { fundingDays: number | null });

const defaultFilters: LenderFilters = {
  loanTypes: [],
  minAmount: 10000,
  maxAmount: 10000000,
  maxLTV: 100,
  state: "All States",
  fundingSpeed: [],
};

export default function LenderBrowser() {
  const navigate = useNavigate();
  const [filters, setFilters] = React.useState<LenderFilters>(defaultFilters);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [sortBy, setSortBy] = React.useState("name");
  const [viewMode, setViewMode] = React.useState<"grid" | "list">("grid");

  const { data: lenders = [], isLoading } = useQuery({
    queryKey: ["marketplace-lenders-browse"],
    queryFn: async () => {
      const { data, error } = await supabase.from("marketplace_lenders").select("*").eq("is_active", true);
      if (error) throw error;
      return (data || []).map(mapLender);
    },
  });

  const filteredLenders = React.useMemo(() => {
    return lenders
      .filter((lender) => {
        // Search
        if (searchQuery && !lender.name.toLowerCase().includes(searchQuery.toLowerCase())) {
          return false;
        }
        // Loan type
        if (filters.loanTypes.length > 0) {
          const lenderType = lender.type.toLowerCase().replace(/\s+/g, "-");
          if (!filters.loanTypes.some((t) => lenderType.includes(t))) {
            return false;
          }
        }
        // Amount range
        if ((lender.maxLoan != null && lender.maxLoan < filters.minAmount) || (lender.minLoan != null && lender.minLoan > filters.maxAmount)) {
          return false;
        }
        // Max LTV
        if (filters.maxLTV < 100 && lender.maxLTV != null && lender.maxLTV < filters.maxLTV) {
          return false;
        }
        // Funding speed
        if (filters.fundingSpeed.length > 0) {
          const maxDays = Math.max(...filters.fundingSpeed.map((f) => ({ "same-day": 0, "1-3-days": 3, "1-week": 7, "2-weeks": 14 } as Record<string, number>)[f] ?? 9999));
          const days = (lender as any).fundingDays;
          if (days == null || days > maxDays) return false;
        }
        // State
        if (filters.state && filters.state !== "All States" && lender.states.length > 0 && !lender.states.includes(filters.state)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "funding") return ((a as any).fundingDays ?? 9999) - ((b as any).fundingDays ?? 9999);
        return a.name.localeCompare(b.name);
      });
  }, [lenders, filters, searchQuery, sortBy]);

  const handleViewDetails = (id: string) => {
    navigate(`/capital/lenders?lender=${id}`);
  };

  const handleRequestQuote = (id: string) => {
    navigate(`/marketplace/request?lender=${id}`);
  };

  const handleApplyFilters = () => {
    // Filters are already applied reactively
  };

  const handleClearFilters = () => {
    setFilters(defaultFilters);
  };

  return (
    <DashboardLayout breadcrumbs={[{ label: "Marketplace", href: "/marketplace" }, { label: "Lenders" }]}>
      <div className="flex flex-col lg:flex-row gap-lg">
        {/* Filters Sidebar - Desktop */}
        <div className="hidden lg:block w-72 flex-shrink-0">
          <LenderFiltersPanel
            filters={filters}
            onChange={setFilters}
            onApply={handleApplyFilters}
            onClear={handleClearFilters}
          />
        </div>

        {/* Main Content */}
        <div className="flex-1 min-w-0">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-lg">
            <div>
              <h1 className="text-h1 font-semibold text-content">Browse Lenders</h1>
              <p className="text-body text-content-secondary">
                {filteredLenders.length} lenders available
              </p>
            </div>

            {/* Mobile Filter Button */}
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="secondary" className="lg:hidden">
                  <SlidersHorizontal className="h-4 w-4 mr-2" />
                  Filters
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-80 p-0">
                <div className="p-4">
                  <LenderFiltersPanel
                    filters={filters}
                    onChange={setFilters}
                    onApply={handleApplyFilters}
                    onClear={handleClearFilters}
                  />
                </div>
              </SheetContent>
            </Sheet>
          </div>

          {/* Search & Sort Bar */}
          <div className="flex flex-col sm:flex-row gap-3 mb-md">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-content-tertiary" />
              <Input
                placeholder="Search lenders..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="flex gap-2">
              <Select value={sortBy} onValueChange={setSortBy}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent className="bg-card">
                  <SelectItem value="name">Name</SelectItem>
                  <SelectItem value="funding">Fastest Funding</SelectItem>
                </SelectContent>
              </Select>
              <div className="flex border border-border rounded-small">
                <button
                  onClick={() => setViewMode("grid")}
                  className={`px-3 py-2 ${viewMode === "grid" ? "bg-surface-secondary" : ""}`}
                >
                  <Grid3X3 className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setViewMode("list")}
                  className={`px-3 py-2 ${viewMode === "list" ? "bg-surface-secondary" : ""}`}
                >
                  <List className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Active Filters */}
          {(filters.loanTypes.length > 0 || filters.fundingSpeed.length > 0) && (
            <div className="flex flex-wrap gap-2 mb-md">
              {filters.loanTypes.map((type) => (
                <Badge key={type} variant="secondary" className="gap-1">
                  {type}
                  <button
                    onClick={() =>
                      setFilters({
                        ...filters,
                        loanTypes: filters.loanTypes.filter((t) => t !== type),
                      })
                    }
                    className="ml-1 hover:text-destructive"
                  >
                    ×
                  </button>
                </Badge>
              ))}
              {filters.fundingSpeed.map((speed) => (
                <Badge key={speed} variant="secondary" className="gap-1">
                  {speed}
                  <button
                    onClick={() =>
                      setFilters({
                        ...filters,
                        fundingSpeed: filters.fundingSpeed.filter((s) => s !== speed),
                      })
                    }
                    className="ml-1 hover:text-destructive"
                  >
                    ×
                  </button>
                </Badge>
              ))}
            </div>
          )}

          {/* Lender Grid */}
          <div
            className={
              viewMode === "grid"
                ? "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-md"
                : "space-y-md"
            }
          >
            {filteredLenders.map((lender, index) => (
              <LenderCard
                key={lender.id}
                lender={lender}
                onViewDetails={handleViewDetails}
                onRequestQuote={handleRequestQuote}
                className="animate-fade-in"
                style={{ animationDelay: `${index * 50}ms` } as React.CSSProperties}
              />
            ))}
          </div>

          {/* Empty State */}
          {!isLoading && lenders.length === 0 && (
            <div className="text-center py-16">
              <p className="text-body text-content-secondary">No lenders listed yet</p>
            </div>
          )}
          {lenders.length > 0 && filteredLenders.length === 0 && (
            <div className="text-center py-16">
              <p className="text-body text-content-secondary mb-4">
                No lenders match your criteria
              </p>
              <Button variant="secondary" onClick={handleClearFilters}>
                Clear Filters
              </Button>
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
