import React, { useState } from "react";
import { PageLayout } from "@/components/layout/page-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { 
  Plus, 
  Search, 
  LayoutGrid,
  List,
  Target,
} from "lucide-react";
import { BuyBoxCard } from "@/components/marketplace-deals/BuyBoxCard";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
} from "@/components/ui/dialog";
import { BuyBoxCreator } from "@/components/property-scout/BuyBoxCreator";
import { BuyBoxWizard } from "@/components/marketplace-deals/BuyBoxWizard";
import { BuyBox as BuyBoxType } from "@/types/property-scout";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables, Json } from "@/integrations/supabase/types";
import { useOrganization } from "@/contexts/OrganizationContext";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { MapPin, Sparkles, X } from "lucide-react";

interface PendingMarketTarget {
  state: string;
  target: { type: "statewide" | "cities" | "counties" | "zips"; values: string };
}

function BuyBoxRefinementBanner() {
  const [items, setItems] = React.useState<PendingMarketTarget[]>([]);

  React.useEffect(() => {
    try {
      const raw = localStorage.getItem("buybox_pending_refinement");
      if (raw) setItems(JSON.parse(raw));
    } catch {}
  }, []);

  const dismiss = () => {
    setItems([]);
    try {
      localStorage.removeItem("buybox_pending_refinement");
    } catch {}
  };

  if (items.length === 0) return null;

  const needsRefinement = items.filter((i) => i.target.type === "statewide" || !i.target.values.trim());

  return (
    <div className="mb-6 rounded-xl border border-primary/30 bg-primary/5 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="rounded-md bg-primary/10 p-2">
            <Sparkles className="h-4 w-4 text-primary" />
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">Refine Your Buy Box Markets</h3>
            <p className="text-xs text-muted-foreground">
              You Picked {items.length} {items.length === 1 ? "State" : "States"} During Setup. Narrow Each One To Cities, Counties, Or Zip Codes For Sharper Lead Targeting.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {items.map((i) => (
                <div
                  key={i.state}
                  className="flex items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1 text-xs"
                >
                  <MapPin className="h-3 w-3 text-primary" />
                  <span className="font-semibold">{i.state}</span>
                  <span className="text-muted-foreground">
                    {i.target.type === "statewide"
                      ? "Statewide"
                      : `${i.target.type}: ${i.target.values || "Not Set"}`}
                  </span>
                  {needsRefinement.find((n) => n.state === i.state) && (
                    <span className="ml-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                      Refine
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
        <button
          onClick={dismiss}
          className="text-muted-foreground hover:text-foreground transition-colors"
          aria-label="Dismiss"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}


type BuyBoxRow = Tables<"buy_boxes">;
type BuyBoxView = BuyBoxType & { matchCount: number | null; offersSent: number | null; dealsClosed: number | null };

const DEFAULT_REQUIRED: BuyBoxType["requiredFields"] = {
  address: true, propertyType: true, estimatedValue: true, condition: true,
  photos: { required: true, minimum: 3 }, ownerInfo: true, motivationLevel: true, notes: false,
};

/** criteria jsonb holds the wizard criteria plus description/requiredFields/visibleToScouts under underscore keys */
function rowToView(r: BuyBoxRow): BuyBoxView {
  const c = (r.criteria && typeof r.criteria === "object" && !Array.isArray(r.criteria) ? r.criteria : {}) as Record<string, unknown>;
  const { _description, _requiredFields, _visibleToScouts, ...criteria } = c;
  return {
    id: r.id, name: r.name, ownerId: r.user_id, isActive: r.is_active ?? false,
    description: (_description as string) || undefined,
    visibleToScouts: (_visibleToScouts as string[]) || [],
    requiredFields: (_requiredFields as BuyBoxType["requiredFields"]) || DEFAULT_REQUIRED,
    criteria: criteria as BuyBoxType["criteria"],
    createdAt: r.created_at || "", updatedAt: r.updated_at || "",
    matchCount: null, offersSent: r.total_offers_sent, dealsClosed: r.total_deals_closed,
  };
}

function toCriteria(bb: Partial<BuyBoxType>, prev?: BuyBoxType): Json {
  return {
    ...(bb.criteria ?? prev?.criteria ?? {}),
    _description: bb.description ?? prev?.description ?? null,
    _requiredFields: bb.requiredFields ?? prev?.requiredFields ?? DEFAULT_REQUIRED,
    _visibleToScouts: bb.visibleToScouts ?? prev?.visibleToScouts ?? [],
  } as unknown as Json;
}

const BuyBox: React.FC = () => {
  const { organization } = useOrganization();
  const qc = useQueryClient();
  const queryKey = ["buy-boxes", organization?.id];
  const { data: buyBoxes = [], isLoading, error } = useQuery({
    queryKey,
    enabled: !!organization?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("buy_boxes").select("*")
        .eq("organization_id", organization!.id).order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []).map(rowToView);
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey });
  const [searchQuery, setSearchQuery] = useState("");
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [editingBuyBox, setEditingBuyBox] = useState<BuyBoxType | null>(null);
  const [pendingDelete, setPendingDelete] = useState<BuyBoxView | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");

  const filteredBuyBoxes = buyBoxes.filter(
    (bb) =>
      bb.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      bb.description?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSave = async (buyBox: Partial<BuyBoxType>) => {
    try {
      if (editingBuyBox) {
        const { error } = await supabase.from("buy_boxes").update({
          name: buyBox.name || editingBuyBox.name,
          is_active: buyBox.isActive ?? editingBuyBox.isActive,
          criteria: toCriteria(buyBox, editingBuyBox),
        }).eq("id", editingBuyBox.id);
        if (error) throw error;
        toast.success("Buy box updated");
      } else {
        await insertBox({ ...buyBox, name: buyBox.name || "Untitled Buy Box" });
        toast.success("Buy box created");
      }
      await refresh();
      setShowCreateDialog(false);
      setEditingBuyBox(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save buy box");
    }
  };

  const insertBox = async (bb: Partial<BuyBoxType>) => {
    if (!organization?.id) throw new Error("No workspace selected");
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("You must be signed in");
    const { error } = await supabase.from("buy_boxes").insert({
      name: bb.name || "Untitled Buy Box", is_active: bb.isActive ?? true,
      criteria: toCriteria(bb), user_id: user.id, organization_id: organization.id,
    });
    if (error) throw error;
  };

  const handleToggleActive = async (id: string) => {
    const bb = buyBoxes.find((b) => b.id === id);
    if (!bb) return;
    const { error } = await supabase.from("buy_boxes").update({ is_active: !bb.isActive }).eq("id", id);
    if (error) return toast.error(error.message);
    await refresh();
    toast.success(bb.isActive ? "Buy box paused" : "Buy box activated");
  };

  const handleDuplicate = async (buyBox: BuyBoxType) => {
    try {
      await insertBox({ ...buyBox, name: `${buyBox.name} (Copy)` });
      await refresh();
      toast.success("Buy box duplicated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not duplicate buy box");
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const { error } = await supabase.from("buy_boxes").delete().eq("id", pendingDelete.id);
    if (error) return toast.error(error.message);
    setPendingDelete(null);
    await refresh();
    toast.success("Buy box deleted");
  };

  return (
    <PageLayout title="Buy Box">
      <BuyBoxRefinementBanner />
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold">Buy Box</h1>
          <p className="text-muted-foreground">Define your investment criteria to find matching deals</p>
        </div>
        <Button onClick={() => setShowCreateDialog(true)} className="gap-2">
          <Plus className="h-4 w-4" />
          Create Buy Box
        </Button>
      </div>

      {/* Search & View Toggle */}
      <div className="flex items-center justify-between gap-4 mb-6">
        <div className="relative max-w-md flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search Buy Boxes..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        <ToggleGroup 
          type="single" 
          value={viewMode} 
          onValueChange={(v) => v && setViewMode(v as "grid" | "list")}
          className="border rounded-lg p-1"
        >
          <ToggleGroupItem value="list" aria-label="List view" className="h-8 w-8 p-0">
            <List className="h-4 w-4" />
          </ToggleGroupItem>
          <ToggleGroupItem value="grid" aria-label="Grid view" className="h-8 w-8 p-0">
            <LayoutGrid className="h-4 w-4" />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {/* Buy Box Grid/List */}
      <div className={viewMode === "grid" 
        ? "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" 
        : "flex flex-col gap-3"
      }>
        {filteredBuyBoxes.map((buyBox) => (
          <BuyBoxCard
            key={buyBox.id}
            buyBox={buyBox}
            viewMode={viewMode}
            onEdit={(bb) => {
              setEditingBuyBox(bb);
              setShowCreateDialog(true);
            }}
            onDuplicate={handleDuplicate}
            onToggleActive={handleToggleActive}
            onDelete={(id) => setPendingDelete(buyBoxes.find((b) => b.id === id) || null)}
          />
        ))}

        {isLoading && <p className="text-sm text-muted-foreground">Loading buy boxes…</p>}
        {error && <p className="text-sm text-destructive">Could not load buy boxes.</p>}
        {/* Empty State */}
        {!isLoading && !error && filteredBuyBoxes.length === 0 && (
          <div className="col-span-full flex flex-col items-center justify-center py-12 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted mb-4">
              <Target className="h-8 w-8 text-muted-foreground" />
            </div>
            <h3 className="text-lg font-semibold mb-1">{searchQuery ? "No buy boxes found" : "No buy boxes yet"}</h3>
            <p className="text-muted-foreground mb-4">
              {searchQuery
                ? "Try adjusting your search terms"
                : "Create your first buy box to start finding matching deals"}
            </p>
            {!searchQuery && (
              <Button onClick={() => setShowCreateDialog(true)} className="gap-2">
                <Plus className="h-4 w-4" />
                Create Buy Box
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Create/Edit Dialog */}
      <Dialog
        open={showCreateDialog}
        onOpenChange={(open) => {
          setShowCreateDialog(open);
          if (!open) setEditingBuyBox(null);
        }}
      >
        <DialogContent size="xl">
          <DialogHeader>
            <DialogTitle>Create Your BuyBox</DialogTitle>
            <DialogDescription>Set your investment criteria to start matching with deals</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <BuyBoxWizard
              onSave={handleSave}
              onCancel={() => {
                setShowCreateDialog(false);
                setEditingBuyBox(null);
              }}
              existingBuyBox={editingBuyBox || undefined}
            />
          </DialogBody>
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!pendingDelete} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{pendingDelete?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>This permanently removes this one buy box.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageLayout>
  );
};

export default BuyBox;
