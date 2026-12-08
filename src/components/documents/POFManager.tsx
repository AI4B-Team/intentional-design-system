import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { AlertTriangle, Clock, DollarSign, Download, Eye, FileText, Landmark, Loader2, MoreVertical, Plus, RefreshCw, ShieldAlert, ShieldCheck, Star, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { format, differenceInDays, isPast, parseISO } from "date-fns";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { usePOFDocuments, usePOFMutations, getPOFSignedUrl, type POFDocument } from "@/hooks/usePOFDocuments";

interface POFManagerProps {
  onBack: () => void;
}

type ExpirationStatus = "expired" | "critical" | "warning" | "valid";

const expDate = (p: POFDocument) => parseISO(p.expiration_date);

function getExpirationStatus(d: Date): ExpirationStatus {
  const days = differenceInDays(d, new Date());
  if (isPast(d) && days < 0) return "expired";
  if (days <= 7) return "critical";
  if (days <= 30) return "warning";
  return "valid";
}

function StatusBadge({ status, daysLeft }: { status: ExpirationStatus; daysLeft: number }) {
  if (status === "expired") return <Badge variant="destructive" className="gap-1"><ShieldAlert className="h-3 w-3" />Expired</Badge>;
  if (status === "critical") return <Badge className="gap-1 bg-destructive/90 text-destructive-foreground"><AlertTriangle className="h-3 w-3" />Expires In {daysLeft} Days</Badge>;
  if (status === "warning") return <Badge variant="outline" className="gap-1 border-warning text-warning bg-warning/10"><Clock className="h-3 w-3" />Expires In {daysLeft} Days</Badge>;
  return <Badge variant="outline" className="gap-1 border-success text-success bg-success/10"><ShieldCheck className="h-3 w-3" />Valid</Badge>;
}

const formatCurrency = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

function ComingSoon({ children }: { children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild><span className="inline-flex">{children}</span></TooltipTrigger>
      <TooltipContent>Coming soon</TooltipContent>
    </Tooltip>
  );
}

export function POFManager({ onBack: _onBack }: POFManagerProps) {
  const { data: rows = [], isLoading, error } = usePOFDocuments();
  const { upload, remove } = usePOFMutations();
  const qc = useQueryClient();
  const [isAddOpen, setIsAddOpen] = React.useState(false);
  const [toDelete, setToDelete] = React.useState<POFDocument | null>(null);
  const [form, setForm] = React.useState({ lenderName: "", amount: "", expirationDate: "", notes: "" });
  const [file, setFile] = React.useState<File | null>(null);

  // The default POF is the valid document most recently marked default (latest updated_at).
  const pofs = rows;
  const validPofs = pofs.filter((p) => getExpirationStatus(expDate(p)) !== "expired");
  const expiredPofs = pofs.filter((p) => getExpirationStatus(expDate(p)) === "expired");
  const warningPofs = pofs.filter((p) => ["critical", "warning"].includes(getExpirationStatus(expDate(p))));
  const defaultPof = [...validPofs].sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];

  const handleSetDefault = async (pof: POFDocument) => {
    if (getExpirationStatus(expDate(pof)) === "expired") {
      toast.error("Cannot set an expired POF as default");
      return;
    }
    const { error: err } = await supabase.from("proof_of_funds").update({ updated_at: new Date().toISOString() }).eq("id", pof.id);
    if (err) return toast.error("Could not set default", { description: err.message });
    await qc.invalidateQueries({ queryKey: ["pof-documents"] });
    toast.success(`"${pof.lender_name || pof.file_name}" set as default POF`);
  };

  const openFile = async (pof: POFDocument, download: boolean) => {
    const url = await getPOFSignedUrl(pof.file_url);
    if (!url) return toast.error("Could not open file");
    if (download) {
      const a = document.createElement("a");
      a.href = url;
      a.download = pof.file_name;
      a.click();
    } else {
      window.open(url, "_blank", "noopener");
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await remove.mutateAsync(toDelete);
      toast.success(`"${toDelete.lender_name || toDelete.file_name}" POF deleted`);
      setToDelete(null);
    } catch (e) {
      toast.error("Could not delete POF", { description: (e as Error).message });
    }
  };

  const handleAdd = async () => {
    if (!file || !form.amount || !form.expirationDate) {
      toast.error("Please choose a file and fill in amount and expiration date");
      return;
    }
    try {
      await upload.mutateAsync({ file, amount: parseFloat(form.amount), lenderName: form.lenderName, expirationDate: form.expirationDate, notes: form.notes });
      toast.success("POF document added");
      setForm({ lenderName: "", amount: "", expirationDate: "", notes: "" });
      setFile(null);
      setIsAddOpen(false);
    } catch (e) {
      toast.error("Upload failed", { description: (e as Error).message });
    }
  };

  const renewButton = (
    <ComingSoon>
      <Button variant="outline" size="sm" className="gap-2" disabled>
        <RefreshCw className="h-3 w-3" />
        Request Renewal
      </Button>
    </ComingSoon>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-foreground">Proof Of Funds</h2>
          <p className="text-muted-foreground">Manage your POF documents for transactions</p>
        </div>
        <Button onClick={() => setIsAddOpen(true)} className="gap-2"><Plus className="h-4 w-4" />Add POF</Button>
      </div>

      {expiredPofs.length > 0 && (
        <Card className="p-4 border-destructive bg-destructive/5">
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-destructive mt-0.5" />
            <div className="flex-1">
              <h4 className="font-semibold text-destructive">{expiredPofs.length} Expired POF Document{expiredPofs.length > 1 ? "s" : ""}</h4>
              <p className="text-sm text-muted-foreground mt-1">These documents are no longer valid. Upload a renewed document from your lender.</p>
              <div className="mt-3">{renewButton}</div>
            </div>
          </div>
        </Card>
      )}
      {warningPofs.length > 0 && expiredPofs.length === 0 && (
        <Card className="p-4 border-warning bg-warning/5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-warning mt-0.5" />
            <div>
              <h4 className="font-semibold text-warning">{warningPofs.length} POF Document{warningPofs.length > 1 ? "s" : ""} Expiring Soon</h4>
              <p className="text-sm text-muted-foreground mt-1">Get renewed documents before these expire.</p>
            </div>
          </div>
        </Card>
      )}

      {defaultPof && (
        <Card className="p-4 border-primary bg-primary/5">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-primary/20 flex items-center justify-center"><Star className="h-5 w-5 text-primary fill-primary" /></div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <h4 className="font-semibold text-foreground">Default POF</h4>
                <StatusBadge status={getExpirationStatus(expDate(defaultPof))} daysLeft={differenceInDays(expDate(defaultPof), new Date())} />
              </div>
              <p className="text-sm text-muted-foreground">{defaultPof.lender_name || defaultPof.file_name} • <span className="tabular-nums">{formatCurrency(Number(defaultPof.amount))}</span></p>
            </div>
            <div className="text-right">
              <p className="text-sm font-medium">Expires</p>
              <p className="text-sm text-muted-foreground tabular-nums">{format(expDate(defaultPof), "MMM dd, yyyy")}</p>
            </div>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { icon: ShieldCheck, cls: "bg-success/10 text-success", value: String(validPofs.length), label: "Valid Documents" },
          { icon: Clock, cls: "bg-warning/10 text-warning", value: String(warningPofs.length), label: "Expiring Soon" },
          { icon: DollarSign, cls: "bg-primary/10 text-primary", value: formatCurrency(validPofs.reduce((s, p) => s + Number(p.amount), 0)), label: "Total Available" },
        ].map((s) => (
          <Card key={s.label} className="p-4">
            <div className="flex items-center gap-3">
              <div className={cn("h-10 w-10 rounded-lg flex items-center justify-center", s.cls)}><s.icon className="h-5 w-5" /></div>
              <div>
                <p className="text-2xl font-bold text-foreground tabular-nums">{s.value}</p>
                <p className="text-sm text-muted-foreground">{s.label}</p>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <div className="space-y-3">
        <h3 className="font-semibold text-foreground">All Documents</h3>
        {isLoading ? (
          <Card className="p-8 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></Card>
        ) : error ? (
          <Card className="p-8 text-center text-sm text-destructive">Could not load POF documents: {(error as Error).message}</Card>
        ) : pofs.length === 0 ? (
          <Card className="p-8 text-center">
            <FileText className="h-12 w-12 text-muted-foreground/50 mx-auto mb-4" />
            <h4 className="font-medium text-foreground mb-2">No POF Documents</h4>
            <p className="text-sm text-muted-foreground mb-4">Upload your first proof of funds document to get started.</p>
            <Button onClick={() => setIsAddOpen(true)} className="gap-2"><Plus className="h-4 w-4" />Add POF</Button>
          </Card>
        ) : (
          <div className="space-y-2">
            {pofs.map((pof) => {
              const status = getExpirationStatus(expDate(pof));
              const isDefault = defaultPof?.id === pof.id;
              return (
                <Card key={pof.id} className={cn("p-4", status === "expired" && "opacity-75 bg-muted/30", isDefault && "ring-2 ring-primary/20")}>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-4 min-w-0">
                      <div className={cn("h-12 w-12 shrink-0 rounded-lg flex items-center justify-center", status === "valid" ? "bg-success/10 text-success" : status === "warning" ? "bg-warning/10 text-warning" : "bg-destructive/10 text-destructive")}>
                        <Landmark className="h-6 w-6" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-semibold text-foreground truncate">{pof.lender_name || "Unnamed Lender"}</h4>
                          {isDefault && <Badge variant="secondary" className="gap-1"><Star className="h-3 w-3 fill-current" />Default</Badge>}
                          <StatusBadge status={status} daysLeft={differenceInDays(expDate(pof), new Date())} />
                        </div>
                        <div className="flex items-center gap-4 mt-1 text-sm text-muted-foreground flex-wrap">
                          <span className="text-lg font-bold text-foreground tabular-nums">{formatCurrency(Number(pof.amount))}</span>
                          <span className="tabular-nums">Expires {format(expDate(pof), "MMM dd, yyyy")}</span>
                          <span className="truncate">{pof.file_name}</span>
                        </div>
                        {pof.notes && <p className="text-xs text-muted-foreground mt-1">{pof.notes}</p>}
                      </div>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label="POF actions"><MoreVertical className="h-4 w-4" /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem className="gap-2" onClick={() => openFile(pof, false)}><Eye className="h-4 w-4" />View</DropdownMenuItem>
                        <DropdownMenuItem className="gap-2" onClick={() => openFile(pof, true)}><Download className="h-4 w-4" />Download</DropdownMenuItem>
                        {!isDefault && status !== "expired" && (
                          <DropdownMenuItem className="gap-2" onClick={() => handleSetDefault(pof)}><Star className="h-4 w-4" />Set As Default</DropdownMenuItem>
                        )}
                        <DropdownMenuItem className="gap-2" disabled title="Coming soon"><RefreshCw className="h-4 w-4" />Request Renewal (Coming Soon)</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="gap-2 text-destructive" onClick={() => setToDelete(pof)}><Trash2 className="h-4 w-4" />Delete</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Proof Of Funds</DialogTitle>
            <DialogDescription>Files are stored privately in your workspace.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="pof-file">Document *</Label>
              <Input id="pof-file" type="file" accept=".pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pof-lender">Lender Name</Label>
              <Input id="pof-lender" value={form.lenderName} onChange={(e) => setForm({ ...form, lenderName: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="pof-amount">Amount *</Label>
                <Input id="pof-amount" type="number" min="0" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pof-exp">Expiration Date *</Label>
                <Input id="pof-exp" type="date" value={form.expirationDate} onChange={(e) => setForm({ ...form, expirationDate: e.target.value })} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="pof-notes">Notes</Label>
              <Input id="pof-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddOpen(false)}>Cancel</Button>
            <Button onClick={handleAdd} disabled={upload.isPending}>{upload.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Add Document</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete This POF?</DialogTitle>
            <DialogDescription>The file "{toDelete?.file_name}" will be permanently removed.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setToDelete(null)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={remove.isPending}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
