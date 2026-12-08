import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { FileText, Search, CheckCircle2, ArrowRight, ArrowLeft, ClipboardCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCreateTitleReport } from "@/hooks/useTitleReports";

interface OrderTitleModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  propertyId: string;
  propertyAddress: string;
  legalDescription?: string;
}

type ReportType = "preliminary" | "full";

const reportOptions: { type: ReportType; name: string; description: string; features: string[] }[] = [
  {
    type: "preliminary",
    name: "Preliminary Title Search",
    description: "Ownership, open mortgages, liens and judgments",
    features: ["Current owner verification", "Active mortgages", "Tax lien search", "Judgment search"],
  },
  {
    type: "full",
    name: "Full Title Report",
    description: "Complete chain of title with full encumbrance search",
    features: ["Everything in Preliminary", "Full chain of title", "Easement review", "Covenant restrictions"],
  },
];

/** Saves a real title order (status "requested"). No provider is connected, so the user sends it to their title company and uploads the report they get back. */
export function OrderTitleModal({ open, onOpenChange, propertyId, propertyAddress, legalDescription }: OrderTitleModalProps) {
  const [step, setStep] = useState(1);
  const [selectedType, setSelectedType] = useState<ReportType>("preliminary");
  const [confirmed, setConfirmed] = useState(true);
  const [saved, setSaved] = useState(false);
  const createReport = useCreateTitleReport();

  useEffect(() => {
    if (!open) {
      setStep(1);
      setSelectedType("preliminary");
      setSaved(false);
      setConfirmed(true);
    }
  }, [open]);

  const selected = reportOptions.find((o) => o.type === selectedType)!;

  const handleSave = async () => {
    try {
      await createReport.mutateAsync({ property_id: propertyId, report_type: selectedType, provider: "title_company", requested: true });
      setSaved(true);
    } catch {
      /* toast shown by the hook */
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{saved ? "Title Order Saved" : "Order Title Report"}</DialogTitle>
          {!saved && <DialogDescription>Step {step} of 2</DialogDescription>}
        </DialogHeader>

        <div className="px-6 py-4">
          {saved && (
            <div className="py-4 text-center space-y-3">
              <div className="h-14 w-14 rounded-full bg-success/10 flex items-center justify-center mx-auto">
                <ClipboardCheck className="h-7 w-7 text-success" />
              </div>
              <p className="text-body text-content">Title order saved — send it to your title company.</p>
              <Card variant="default" padding="md" className="text-left space-y-1">
                <p className="text-small"><span className="text-content-tertiary">Property:</span> {propertyAddress}</p>
                <p className="text-small"><span className="text-content-tertiary">Report:</span> {selected.name}</p>
                {legalDescription && <p className="text-small"><span className="text-content-tertiary">Legal:</span> {legalDescription}</p>}
              </Card>
              <p className="text-small text-content-secondary">When the report comes back, upload it on the Title tab or enter the results manually.</p>
            </div>
          )}

          {!saved && step === 1 && (
            <div className="space-y-4">
              {reportOptions.map((option) => (
                <Card
                  key={option.type}
                  variant="default"
                  padding="md"
                  className={cn("cursor-pointer transition-all", selectedType === option.type ? "border-2 border-brand bg-brand/5" : "hover:border-border")}
                  onClick={() => setSelectedType(option.type)}
                >
                  <div className="flex items-center gap-3 mb-3">
                    <div className={cn("h-10 w-10 rounded-medium flex items-center justify-center", option.type === "preliminary" ? "bg-info/10" : "bg-brand/10")}>
                      {option.type === "preliminary" ? <Search className="h-5 w-5 text-info" /> : <FileText className="h-5 w-5 text-brand" />}
                    </div>
                    <div>
                      <h4 className="text-body font-semibold text-content">{option.name}</h4>
                      <p className="text-small text-content-secondary">{option.description}</p>
                    </div>
                  </div>
                  <div className="space-y-1">
                    {option.features.map((f) => (
                      <div key={f} className="flex items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                        <span className="text-small text-content-secondary">{f}</span>
                      </div>
                    ))}
                  </div>
                </Card>
              ))}
              <p className="text-tiny text-content-tertiary">Pricing and turnaround are set by your title company.</p>
            </div>
          )}

          {!saved && step === 2 && (
            <div className="space-y-4">
              <Card variant="default" padding="md">
                <Label className="text-tiny text-content-tertiary uppercase tracking-wide">Property Address</Label>
                <p className="text-body font-medium text-content mt-1">{propertyAddress}</p>
              </Card>
              {legalDescription && (
                <Card variant="default" padding="md">
                  <Label className="text-tiny text-content-tertiary uppercase tracking-wide">Legal Description</Label>
                  <p className="text-small text-content mt-1">{legalDescription}</p>
                </Card>
              )}
              <div className="flex items-start gap-2 p-3 bg-info/5 rounded-medium">
                <Checkbox id="confirm" className="mt-0.5" checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />
                <label htmlFor="confirm" className="text-small text-content-secondary">I confirm this is the correct property for the title search</label>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="flex justify-between">
          {saved ? (
            <Button variant="primary" onClick={() => onOpenChange(false)}>Done</Button>
          ) : (
            <>
              {step > 1 ? (
                <Button variant="ghost" icon={<ArrowLeft />} onClick={() => setStep(1)}>Back</Button>
              ) : (
                <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
              )}
              {step === 1 ? (
                <Button variant="primary" onClick={() => setStep(2)}>
                  Continue <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              ) : (
                <Button variant="primary" onClick={handleSave} disabled={!confirmed || createReport.isPending}>
                  {createReport.isPending ? "Saving…" : "Save Title Order"}
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
