import * as React from "react";
import { PDFDocument } from "pdf-lib";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Send, ArrowRight, ArrowLeft, FileText, Loader2, Save, Building2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useCurrentOrganizationId } from "@/hooks/useOrganizationId";
import { DocumentFieldBuilder } from "./DocumentFieldBuilder";
import { DocumentField } from "@/types/document-fields";
import { SignerManager } from "./SignerManager";
import { DealPicker, type DealData } from "./DealPicker";
import { invokeEsign } from "./useEsignData";
import type { SignatureRequest, SendStep } from "./signature-request-types";
import type { EsignTemplate, SigningLink } from "./esign-types";
import type { DraftRecipient } from "./signing-draft";

const steps: Array<{ id: SendStep; label: string }> = [
  { id: "document", label: "Document" }, { id: "signers", label: "Recipients" },
  { id: "fields", label: "Fields" }, { id: "review", label: "Review" },
];

interface SendFlowDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  draft?: SignatureRequest | null;
  template?: EsignTemplate | null;
  onEmailLinks: (links: SigningLink[]) => void;
}

export function SendFlowDialog({ isOpen, onClose, onSaved, draft, template, onEmailLinks }: SendFlowDialogProps) {
  const { user } = useAuth();
  const organizationId = useCurrentOrganizationId();
  const [step, setStep] = React.useState<SendStep>("document");
  const [envelopeId, setEnvelopeId] = React.useState<string | null>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const [fileDirty, setFileDirty] = React.useState(false);
  const [pageCount, setPageCount] = React.useState(0);
  const [sourcePath, setSourcePath] = React.useState("");
  const [recipients, setRecipients] = React.useState<DraftRecipient[]>([]);
  const [fields, setFields] = React.useState<DocumentField[]>([]);
  const [signingOrder, setSigningOrder] = React.useState<"sequential" | "parallel">("sequential");
  const [selfSignMode, setSelfSignMode] = React.useState<"none" | "auto" | "manual">("none");
  const [selectedDeal, setSelectedDeal] = React.useState<DealData | null>(null);
  const [title, setTitle] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [expirationDays, setExpirationDays] = React.useState(30);
  const [reminderDays, setReminderDays] = React.useState(2);
  const [saving, setSaving] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const initialized = React.useRef("");
  const senderName = String(user?.user_metadata?.full_name || user?.email?.split("@")[0] || "Sender");

  const reset = React.useCallback(() => {
    setStep("document"); setEnvelopeId(null); setFile(null); setFileDirty(false); setPageCount(0); setSourcePath("");
    setRecipients([]); setFields([]); setSigningOrder("sequential"); setSelfSignMode("none"); setSelectedDeal(null);
    setTitle(""); setMessage(""); setExpirationDays(30); setReminderDays(2);
  }, []);

  React.useEffect(() => {
    if (!isOpen || !organizationId || !user) return;
    const key = draft?.id || template?.id || "new";
    if (initialized.current === key) return;
    initialized.current = key;
    reset();
    if (draft) {
      setLoading(true);
      setEnvelopeId(draft.id); setTitle(draft.documentName); setMessage(draft.envelope.message || ""); setPageCount(draft.envelope.page_count);
      setSourcePath(draft.envelope.source_pdf_path); setSigningOrder(draft.envelope.signing_order); setSelfSignMode(draft.envelope.self_sign_mode);
      setRecipients(draft.recipients.map((recipient) => ({ ...recipient })));
      if (draft.envelope.expires_at) setExpirationDays(Math.max(1, Math.ceil((new Date(draft.envelope.expires_at).getTime() - new Date(draft.envelope.created_at).getTime()) / 86400000)));
      setReminderDays(draft.envelope.reminder_frequency_days || 2);
      void Promise.all([
        invokeEsign<{ download_url: string }>("esign-manage", { action: "download", organization_id: organizationId, envelope_id: draft.id, document: "original" }),
        supabase.from("esign_fields").select("*").eq("envelope_id", draft.id),
      ]).then(async ([download, fieldResult]) => {
        if (fieldResult.error) throw fieldResult.error;
        const response = await fetch(download.download_url); if (!response.ok) throw new Error("PDF download failed");
        const blob = await response.blob(); setFile(new File([blob], `${draft.documentName}.pdf`, { type: "application/pdf" }));
        setFields((fieldResult.data ?? []).map((field) => ({ id: field.id, type: field.type, label: field.label || field.type, page: field.page, x: field.x * 100, y: field.y * 100, width: field.width * 100, height: field.height * 100, required: field.required, assignedTo: field.recipient_id, recipientName: draft.recipients.find((item) => item.id === field.recipient_id)?.name })));
      }).catch((error: Error) => toast.error(error.message)).finally(() => setLoading(false));
    } else if (template) {
      setLoading(true); setTitle(template.name); setPageCount(template.page_count);
      const newId = crypto.randomUUID();
      const path = `${organizationId}/envelopes/${newId}/original.pdf`;
      void (async () => {
        const { error: copyError } = await supabase.storage.from("esign-documents").copy(template.source_pdf_path, path);
        if (copyError) throw copyError;
        const { data: signed, error: signedError } = await supabase.storage.from("esign-documents").createSignedUrl(path, 600);
        if (signedError || !signed) throw signedError;
        const response = await fetch(signed.signedUrl); const blob = await response.blob();
        setFile(new File([blob], `${template.name}.pdf`, { type: "application/pdf" })); setSourcePath(path); setEnvelopeId(newId);
        const roleRecipients = template.roles.map((role) => ({ id: crypto.randomUUID(), name: role.label, email: role.is_sender ? user.email || "" : "", role: role.role, routing_order: role.routing_order, is_sender: role.is_sender }));
        if (roleRecipients.some((item) => item.is_sender)) setSelfSignMode("manual");
        setRecipients(roleRecipients);
        setFields(template.fields.map((field) => { const roleIndex = template.roles.findIndex((role) => role.key === field.role_key); const recipient = roleRecipients[roleIndex]; return { id: crypto.randomUUID(), type: field.type, label: field.label || field.type, page: field.page, x: field.x * 100, y: field.y * 100, width: field.width * 100, height: field.height * 100, required: field.required, assignedTo: recipient?.id || "", recipientName: recipient?.name }; }).filter((field) => field.assignedTo));
      })().catch((error: Error) => toast.error(error.message)).finally(() => setLoading(false));
    }
  }, [isOpen, draft, template, organizationId, user, reset]);

  React.useEffect(() => {
    setFields((current) => current.filter((field) => recipients.some((recipient) => recipient.id === field.assignedTo && recipient.role !== "cc")));
  }, [recipients]);

  const changeFile = (next: File | null) => { setFile(next); setFileDirty(!!next); if (next) { const address = selectedDeal?.address?.split(",")[0]; if (!title) setTitle(next.name.replace(/\.pdf$/i, "") + (address ? ` - ${address}` : "")); } };
  const validate = (forSend: boolean) => {
    if (!file || !title.trim()) throw new Error("Upload a PDF and enter a document title");
    if (!organizationId || !user) throw new Error("Your workspace is still loading");
    if (!forSend) return;
    const participants = recipients.filter((recipient) => recipient.role !== "cc");
    if (!participants.length) throw new Error("Add at least one signer or approver");
    for (const recipient of recipients) if (!recipient.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.email)) throw new Error(`Complete the name and email for ${recipient.name || "each recipient"}`);
    for (const participant of participants) if (!fields.some((field) => field.assignedTo === participant.id && field.type === "signature")) throw new Error(`${participant.name} needs a signature field`);
  };
  const persist = async () => {
    if (!organizationId || !user || !file) throw new Error("Document is not ready");
    const id = envelopeId || crypto.randomUUID();
    let path = sourcePath || `${organizationId}/envelopes/${id}/original.pdf`;
    if (fileDirty || !sourcePath) {
      path = `${organizationId}/envelopes/${id}/original.pdf`;
      const { error } = await supabase.storage.from("esign-documents").upload(path, file, { contentType: "application/pdf", upsert: true });
      if (error) throw error;
    }
    let pages = pageCount;
    if (!pages) { const pdf = await PDFDocument.load(await file.arrayBuffer()); pages = pdf.getPageCount(); setPageCount(pages); }
    const result = await invokeEsign<{ envelope_id: string }>("esign-manage", { action: "save_draft", organization_id: organizationId, draft: {
      envelope_id: id, title: title.trim(), message: message.trim(), signing_order: signingOrder,
      self_sign_mode: selfSignMode, source_pdf_path: path, page_count: pages, template_id: template?.id || draft?.envelope.template_id || null,
      property_id: selectedDeal?.id || draft?.envelope.property_id || null,
      expires_at: new Date(Date.now() + expirationDays * 86400000).toISOString(), reminder_frequency_days: reminderDays,
      recipients: recipients.map((recipient) => ({ id: recipient.id, name: recipient.name, email: recipient.email, role: recipient.role, routing_order: recipient.routing_order, is_sender: recipient.is_sender })),
      fields: fields.map((field) => ({ id: field.id, recipient_id: field.assignedTo, type: field.type, page: field.page, x: field.x / 100, y: field.y / 100, width: field.width / 100, height: field.height / 100, required: field.required, label: field.label })),
    } });
    setEnvelopeId(result.envelope_id); setSourcePath(path); setFileDirty(false); return result.envelope_id;
  };
  const saveDraft = async () => { try { setSaving(true); validate(false); await persist(); toast.success("Draft saved"); onSaved(); onClose(); } catch (error) { toast.error(error instanceof Error ? error.message : "Draft could not be saved"); } finally { setSaving(false); } };
  const send = async () => {
    try {
      setSaving(true); validate(true); const id = await persist();
      const result = await invokeEsign<{ signing_links: SigningLink[]; email_not_configured: boolean }>("esign-send", { organization_id: organizationId, envelope_id: id });
      if (result.email_not_configured) onEmailLinks(result.signing_links || []);
      else toast.success("Document sent for signature"); onSaved(); onClose();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Document could not be sent"); } finally { setSaving(false); }
  };
  const next = () => { if (step === "document" && !file) return toast.error("Upload a PDF first"); if (step === "signers" && !recipients.some((item) => item.role !== "cc")) return toast.error("Add at least one signer"); setStep(steps[Math.min(steps.length - 1, steps.findIndex((item) => item.id === step) + 1)].id); };
  const back = () => setStep(steps[Math.max(0, steps.findIndex((item) => item.id === step) - 1)].id);

  return <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
    <DialogContent className="sm:max-w-[1000px] max-h-[85vh]">
      <DialogHeader><DialogTitle>{draft ? "Edit Signature Request" : "Send For Signature"}</DialogTitle><DialogDescription>Upload a real PDF, assign recipients, place fields, and send.</DialogDescription></DialogHeader>
      <div className="flex items-center gap-2 border-b border-border-subtle px-6 pb-3">{steps.map((item, index) => <button key={item.id} onClick={() => index < steps.findIndex((entry) => entry.id === step) && setStep(item.id)} className={`flex items-center gap-2 text-xs ${step === item.id ? "font-semibold text-brand" : "text-muted-foreground"}`}><span className={`flex h-5 w-5 items-center justify-center rounded-full ${step === item.id ? "bg-brand text-primary-foreground" : "bg-muted"}`}>{index + 1}</span>{item.label}{index < steps.length - 1 && <span className="ml-2 h-px w-5 bg-border" />}</button>)}</div>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
        {loading && <div className="flex min-h-[360px] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-brand" /></div>}
        {!loading && step === "document" && <div className="space-y-5"><div className="space-y-2"><Label>Link A Property (Optional)</Label><DealPicker selectedDealId={selectedDeal?.id} onSelect={(deal) => { setSelectedDeal(deal); if (!title) setTitle(`Purchase Agreement - ${deal.address}`); }} /></div><div className="space-y-2"><Label>Document PDF</Label><DocumentFieldBuilder file={file} onFileChange={changeFile} onPageCount={setPageCount} fields={[]} onFieldsChange={() => undefined} recipients={[]} /></div></div>}
        {!loading && step === "signers" && <SignerManager recipients={recipients} onRecipientsChange={setRecipients} signingOrder={signingOrder} onSigningOrderChange={setSigningOrder} selfSignMode={selfSignMode} onSelfSignModeChange={setSelfSignMode} senderName={senderName} senderEmail={user?.email || ""} />}
        {!loading && step === "fields" && <DocumentFieldBuilder file={file} onFileChange={changeFile} onPageCount={setPageCount} fields={fields} onFieldsChange={setFields} recipients={recipients} />}
        {!loading && step === "review" && <div className="mx-auto max-w-2xl space-y-4"><div className="rounded-lg border border-border-subtle bg-surface-secondary p-4"><div className="flex items-center gap-2"><FileText className="h-5 w-5 text-brand" /><div><p className="font-medium">{file?.name}</p><p className="text-xs text-muted-foreground">{pageCount} pages · {recipients.filter((item) => item.role !== "cc").length} signing recipients · {recipients.filter((item) => item.role === "cc").length} CC · {fields.length} fields</p></div></div>{selectedDeal && <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground"><Building2 className="h-3.5 w-3.5" />{selectedDeal.address}</p>}</div><div className="space-y-2"><Label htmlFor="document-title">Email Subject / Document Title</Label><Input id="document-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Purchase Agreement - 123 Main St" /></div><div className="space-y-2"><Label htmlFor="document-message">Message To Recipients</Label><Textarea id="document-message" value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Please review and sign this document." className="min-h-28" /></div><div className="grid grid-cols-2 gap-4"><div className="space-y-2"><Label>Expires After (Days)</Label><Input type="number" min={1} max={365} value={expirationDays} onChange={(event) => setExpirationDays(Math.max(1, Number(event.target.value) || 30))} /></div><div className="space-y-2"><Label>Reminder Frequency</Label><Select value={String(reminderDays)} onValueChange={(value) => setReminderDays(Number(value))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="1">Daily</SelectItem><SelectItem value="2">Every 2 Days</SelectItem><SelectItem value="7">Weekly</SelectItem></SelectContent></Select></div></div></div>}
      </div>
      <DialogFooter className="flex-wrap"><Button variant="outline" onClick={saveDraft} disabled={saving || loading} className="mr-auto gap-2"><Save className="h-4 w-4" /> Save As Draft</Button>{step !== "document" && <Button variant="outline" onClick={back} disabled={saving} className="gap-2"><ArrowLeft className="h-4 w-4" /> Back</Button>}{step !== "review" ? <Button onClick={next} disabled={saving || loading} className="gap-2">Continue <ArrowRight className="h-4 w-4" /></Button> : <Button onClick={send} disabled={saving || loading} className="gap-2">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send For Signature</Button>}</DialogFooter>
    </DialogContent>
  </Dialog>;
}
