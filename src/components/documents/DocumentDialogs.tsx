import * as React from "react";
import { Download, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { canPreviewInline, documentKind, friendlyDocumentError } from "@/lib/documents";
import { signedDocumentUrl, type DocumentRow } from "@/hooks/useDocuments";

const NONE = "__none__";

/** Signed URLs with a download name are served as attachments, so this downloads without leaving the page. */
export function triggerDownload(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function TextPromptDialog({ open, title, description, label, initial = "", submitLabel, onClose, onSubmit, extra }: {
  open: boolean; title: string; description?: string; label: string; initial?: string; submitLabel: string;
  onClose: () => void; onSubmit: (value: string) => Promise<void>; extra?: React.ReactNode;
}) {
  const [value, setValue] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => { if (open) { setValue(initial); setError(null); } }, [open, initial]);
  const submit = async () => {
    if (!value.trim()) return;
    setBusy(true); setError(null);
    try { await onSubmit(value.trim()); onClose(); } catch (e) { setError(friendlyDocumentError(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{title}</DialogTitle>{description && <DialogDescription>{description}</DialogDescription>}</DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="doc-text-prompt">{label}</Label>
          <Input id="doc-text-prompt" value={value} maxLength={255} autoFocus onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} />
          {extra}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy || !value.trim()}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{submitLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmDialog({ open, title, description, confirmLabel, destructive, onClose, onConfirm, children }: {
  open: boolean; title: string; description: React.ReactNode; confirmLabel: string; destructive?: boolean;
  onClose: () => void; onConfirm: () => Promise<void>; children?: React.ReactNode;
}) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => { if (open) setError(null); }, [open]);
  const run = async () => {
    setBusy(true); setError(null);
    try { await onConfirm(); onClose(); } catch (e) { setError(friendlyDocumentError(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
        {children}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant={destructive ? "destructive" : "default"} onClick={run} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{confirmLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface PickerOption { id: string; label: string }

export function PickerDialog({ open, title, description, fields, submitLabel, onClose, onSubmit, extra }: {
  open: boolean; title: string; description?: string; submitLabel: string; extra?: React.ReactNode;
  fields: { key: string; label: string; options: PickerOption[]; initial: string | null; noneLabel?: string }[];
  onClose: () => void; onSubmit: (values: Record<string, string | null>) => Promise<void>;
}) {
  const [values, setValues] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (open) { setValues(Object.fromEntries(fields.map((f) => [f.key, f.initial ?? NONE]))); setError(null); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const submit = async () => {
    setBusy(true); setError(null);
    try { await onSubmit(Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v === NONE ? null : v]))); onClose(); }
    catch (e) { setError(friendlyDocumentError(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{title}</DialogTitle>{description && <DialogDescription>{description}</DialogDescription>}</DialogHeader>
        <div className="space-y-4">
          {fields.map((f) => (
            <div key={f.key} className="space-y-2">
              <Label>{f.label}</Label>
              <Select value={values[f.key] ?? NONE} onValueChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))}>
                <SelectTrigger aria-label={f.label}><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-72">
                  <SelectItem value={NONE}>{f.noneLabel ?? "None"}</SelectItem>
                  {f.options.map((o) => <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ))}
          {extra}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{submitLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PreviewDialog({ doc, onClose }: { doc: DocumentRow | null; onClose: () => void }) {
  const [url, setUrl] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let live = true;
    setUrl(null); setError(null);
    if (doc && canPreviewInline(doc.mime_type)) signedDocumentUrl(doc).then((u) => live && setUrl(u), (e) => live && setError(friendlyDocumentError(e)));
    return () => { live = false; };
  }, [doc]);
  const download = async () => {
    if (!doc) return;
    try { triggerDownload(await signedDocumentUrl(doc, true)); } catch (e) { setError(friendlyDocumentError(e)); }
  };
  const kind = documentKind(doc?.mime_type);
  return (
    <Dialog open={!!doc} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-4xl max-h-[85vh] flex flex-col">
        <DialogHeader><DialogTitle className="truncate pr-6">{doc?.name}</DialogTitle><DialogDescription>Secure Preview Link Expires In 5 Minutes</DialogDescription></DialogHeader>
        <div className="flex-1 min-h-0 overflow-auto rounded-lg border border-border bg-muted/30 flex items-center justify-center">
          {error ? <p role="alert" className="text-sm text-destructive p-6">{error}</p>
            : !doc || !canPreviewInline(doc.mime_type) ? <p className="text-sm text-muted-foreground p-6">Preview Isn't Available For This File Type. Download It Instead.</p>
            : !url ? <Loader2 className="h-6 w-6 animate-spin text-muted-foreground m-10" aria-label="Loading Preview" />
            : kind === "pdf" ? <iframe title={`Preview Of ${doc.name}`} src={url} className="w-full h-[65vh] bg-background" />
            : <img src={url} alt={doc.name} className="max-h-[65vh] max-w-full object-contain" />}
        </div>
        <DialogFooter><Button variant="outline" onClick={download}><Download className="h-4 w-4" />Download</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
