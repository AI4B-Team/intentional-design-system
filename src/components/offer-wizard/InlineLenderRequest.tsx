import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Building, ExternalLink, Mail } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";

interface InlineLenderRequestProps {
  offerAmount: number;
  propertyAddress: string;
  propertyState: string;
  onClose: () => void;
  /** Kept for API compatibility; a POF is only attached once the real document is uploaded. */
  onSuccess?: (pofId: string) => void;
}

const money = (v: number | null) =>
  v == null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(v);

/** Lists real lenders (marketplace_lenders) that fit the amount and state; contact happens through their own email or application. */
export function InlineLenderRequest({ offerAmount, propertyAddress, propertyState, onClose }: InlineLenderRequestProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data: lenders = [], isLoading } = useQuery({
    queryKey: ["marketplace-lenders"],
    queryFn: async () => {
      const { data, error } = await supabase.from("marketplace_lenders").select("*").eq("is_active", true).order("name");
      if (error) throw error;
      return data || [];
    },
  });
  const fits = lenders.filter(
    (l) =>
      (l.min_loan_amount == null || Number(l.min_loan_amount) <= offerAmount) &&
      (l.max_loan_amount == null || Number(l.max_loan_amount) >= offerAmount) &&
      (!l.states_served?.length || !propertyState || l.states_served.includes(propertyState)),
  );
  const selected = fits.find((l) => l.id === selectedId) || null;
  const mailto = selected?.contact_email
    ? `mailto:${selected.contact_email}?subject=${encodeURIComponent(`Proof of funds request – ${propertyAddress}`)}&body=${encodeURIComponent(`Hello,\n\nI'd like a proof of funds letter for ${money(offerAmount)} for ${propertyAddress}.\n\nThank you.`)}`
    : null;

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building className="h-5 w-5 text-primary" />
            Get Proof Of Funds From A Lender
          </DialogTitle>
        </DialogHeader>
        <div className="p-3 bg-muted/50 rounded-lg text-sm text-muted-foreground">
          Amount: <span className="text-foreground font-medium">{money(offerAmount)}</span> · State: <span className="text-foreground font-medium">{propertyState || "—"}</span>
        </div>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading lenders…</p>
        ) : fits.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">No lenders in the directory fit this amount and state yet.</p>
        ) : (
          <div className="space-y-2">
            {fits.map((l) => (
              <Card key={l.id} onClick={() => setSelectedId(l.id)} className={cn("p-4 cursor-pointer", selectedId === l.id && "border-primary bg-primary/5")}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{l.name}{l.company ? ` · ${l.company}` : ""}</p>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {l.lender_type && <Badge variant="secondary">{l.lender_type}</Badge>}
                      {l.typical_funding_days != null && <Badge variant="outline">Funds In ~{l.typical_funding_days} Days</Badge>}
                      {(l.loan_purposes || []).map((p) => <Badge key={p} variant="outline">{p}</Badge>)}
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground text-right tabular-nums">{money(l.min_loan_amount != null ? Number(l.min_loan_amount) : null)} – {money(l.max_loan_amount != null ? Number(l.max_loan_amount) : null)}</p>
                </div>
              </Card>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground">Once the lender sends your letter, upload it under Proof Of Funds to attach it to offers.</p>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>Close</Button>
          {selected?.application_url && (
            <Button variant="outline" asChild><a href={selected.application_url} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4 mr-1" />Apply Online</a></Button>
          )}
          <Button asChild={!!mailto} disabled={!mailto}>
            {mailto ? <a href={mailto}><Mail className="h-4 w-4 mr-1" />Email Lender</a> : <span>Email Lender</span>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
