import * as React from "react";
import { CheckCircle2, Loader2, Upload, XCircle } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ACCEPT_ATTRIBUTE, friendlyDocumentError, validateUploadFile } from "@/lib/documents";
import { uploadDocument } from "@/hooks/useDocuments";

interface Item { key: string; name: string; pct: number; status: "uploading" | "done" | "error"; error?: string }

export function UploadZone({ organizationId, folderId, propertyId, dealSourceId, onUploaded, compact }: {
  organizationId: string; folderId: string | null; propertyId?: string | null; dealSourceId?: string | null; onUploaded: () => void; compact?: boolean;
}) {
  const [items, setItems] = React.useState<Item[]>([]);
  const [dragging, setDragging] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);

  const patch = (key: string, p: Partial<Item>) => setItems((s) => s.map((i) => (i.key === key ? { ...i, ...p } : i)));
  const start = async (files: File[]) => {
    const batch = files.map((f) => ({ f, key: crypto.randomUUID(), check: validateUploadFile(f) }));
    setItems((s) => [...batch.map(({ f, key, check }) => ({ key, name: f.name, pct: 0, status: check.ok ? "uploading" as const : "error" as const, error: check.ok === false ? check.reason : undefined })), ...s].slice(0, 30));
    let any = false;
    await Promise.all(batch.filter((b) => b.check.ok).map(async ({ f, key }) => {
      try {
        await uploadDocument({ organizationId, file: f, folderId, propertyId, dealSourceId, onProgress: (pct) => patch(key, { pct }) });
        patch(key, { pct: 100, status: "done" }); any = true;
      } catch (e) { patch(key, { status: "error", error: friendlyDocumentError(e) }); }
    }));
    if (any) onUploaded();
  };

  return (
    <div className="space-y-2">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); const fs = Array.from(e.dataTransfer.files); if (fs.length) void start(fs); }}
        className={cn("flex flex-col sm:flex-row items-center justify-center gap-3 rounded-xl border-2 border-dashed px-4 text-center transition-colors", compact ? "py-3" : "py-6", dragging ? "border-primary bg-primary/5" : "border-border bg-muted/20")}
        data-testid="upload-zone"
      >
        <Upload className="h-5 w-5 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Drag Files Here Or</p>
        <Button size="sm" variant="outline" onClick={() => input.current?.click()}>Choose Files</Button>
        <p className="text-xs text-muted-foreground">PDF, Images, Office, TXT, CSV — Up To 50 MB Each</p>
        <input ref={input} type="file" multiple accept={ACCEPT_ATTRIBUTE} className="sr-only" aria-label="Upload Files" data-testid="upload-input"
          onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) void start(fs); }} />
      </div>
      {items.length > 0 && (
        <ul className="space-y-1.5" aria-label="Upload Progress">
          {items.map((i) => (
            <li key={i.key} className="flex items-center gap-3 text-sm">
              {i.status === "uploading" ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : i.status === "done" ? <CheckCircle2 className="h-4 w-4 text-success" /> : <XCircle className="h-4 w-4 text-destructive" />}
              <span className="truncate flex-1 min-w-0">{i.name}</span>
              {i.status === "uploading" && <Progress value={i.pct} className="w-32 h-1.5" />}
              {i.status === "done" && <span className="text-xs text-muted-foreground">Uploaded</span>}
              {i.status === "error" && <span className="text-xs text-destructive" role="alert">{i.error}</span>}
              {i.status !== "uploading" && <button className="text-xs text-muted-foreground hover:text-foreground" aria-label={`Dismiss ${i.name}`} onClick={() => setItems((s) => s.filter((x) => x.key !== i.key))}>✕</button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
