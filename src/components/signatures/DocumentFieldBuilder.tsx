import * as React from "react";
import * as pdfjsLib from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PenTool, Type, Calendar, AlignLeft, CheckSquare, Upload, FileText, X, Trash2, ChevronLeft, ChevronRight, Mail } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { FieldType, DocumentField, fieldTypeConfig } from "@/types/document-fields";
import { recipientColor, type DraftRecipient } from "./signing-draft";

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
const iconMap: Record<string, React.ElementType> = { PenTool, Type, Calendar, AlignLeft, CheckSquare, Mail };

function PdfCanvas({ document, pageNumber, onRatio }: { document: PDFDocumentProxy; pageNumber: number; onRatio: (ratio: number) => void }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    let cancelled = false;
    let task: { cancel: () => void } | undefined;
    document.getPage(pageNumber).then((page) => {
      if (cancelled || !ref.current) return;
      const viewport = page.getViewport({ scale: 1 });
      const scale = Math.min(1.5, 760 / viewport.width);
      const scaled = page.getViewport({ scale });
      const canvas = ref.current;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.floor(scaled.width * ratio);
      canvas.height = Math.floor(scaled.height * ratio);
      canvas.style.width = `${scaled.width}px`;
      canvas.style.height = `${scaled.height}px`;
      onRatio(scaled.height / scaled.width);
      const context = canvas.getContext("2d");
      if (!context) return;
      task = page.render({ canvas, canvasContext: context, viewport: scaled, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] }) as unknown as { cancel: () => void };
      return task;
    }).catch((error: unknown) => { if (!cancelled) console.error("PDF page render failed", error); });
    return () => { cancelled = true; task?.cancel(); };
  }, [document, pageNumber, onRatio]);
  return <canvas ref={ref} className="block h-auto w-full" aria-label={`PDF page ${pageNumber}`} />;
}

interface DocumentFieldBuilderProps {
  file: File | null;
  onFileChange: (file: File | null) => void;
  onPageCount: (count: number) => void;
  fields: DocumentField[];
  onFieldsChange: (fields: DocumentField[]) => void;
  recipients: DraftRecipient[];
}

export function DocumentFieldBuilder({ file, onFileChange, onPageCount, fields, onFieldsChange, recipients }: DocumentFieldBuilderProps) {
  const [pdf, setPdf] = React.useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = React.useState(1);
  const [ratio, setRatio] = React.useState(11 / 8.5);
  const [selectedFieldId, setSelectedFieldId] = React.useState<string | null>(null);
  const [selectedRecipientId, setSelectedRecipientId] = React.useState("");
  const canvasRef = React.useRef<HTMLDivElement>(null);
  const callbacksRef = React.useRef({ onFileChange, onPageCount });
  callbacksRef.current = { onFileChange, onPageCount };
  const participants = recipients.filter((recipient) => recipient.role !== "cc");
  const selectedField = fields.find((field) => field.id === selectedFieldId) || null;

  React.useEffect(() => {
    if (!selectedRecipientId || !participants.some((item) => item.id === selectedRecipientId)) setSelectedRecipientId(participants[0]?.id || "");
  }, [participants, selectedRecipientId]);
  React.useEffect(() => {
    let active = true;
    setPdf(null);
    if (!file) return;
    file.arrayBuffer().then((buffer) => pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise).then((document) => {
      if (!active) return;
      if (document.numPages > 200) throw new Error("too_many_pages");
      setPdf(document); callbacksRef.current.onPageCount(document.numPages); setPage(1);
    }).catch(() => { if (active) { toast.error("This PDF could not be opened"); callbacksRef.current.onFileChange(null); } });
    return () => { active = false; };
  }, [file]);

  const upload = (next: File | undefined) => {
    if (!next) return;
    if (next.type !== "application/pdf") return toast.error("Please upload a PDF file");
    if (next.size > 25 * 1024 * 1024) return toast.error("File must be 25MB or smaller");
    onFieldsChange([]); onFileChange(next);
  };
  const addField = (type: FieldType, point?: { x: number; y: number }) => {
    if (!selectedRecipientId) return toast.error("Add a signer before placing fields");
    const config = fieldTypeConfig[type];
    const recipient = recipients.find((item) => item.id === selectedRecipientId);
    const next: DocumentField = {
      id: crypto.randomUUID(), type, label: config.label,
      x: Math.max(0, Math.min(100 - config.defaultWidth, point?.x ?? 12 + (fields.length * 5) % 55)),
      y: Math.max(0, Math.min(100 - config.defaultHeight, point?.y ?? 12 + (fields.length * 7) % 65)),
      width: config.defaultWidth, height: config.defaultHeight, page,
      required: type === "signature", assignedTo: selectedRecipientId, recipientName: recipient?.name,
    };
    onFieldsChange([...fields, next]); setSelectedFieldId(next.id);
  };
  const updateField = (id: string, values: Partial<DocumentField>) => onFieldsChange(fields.map((field) => field.id === id ? { ...field, ...values } : field));
  const moveField = (event: React.PointerEvent, field: DocumentField, resize = false) => {
    event.preventDefault(); event.stopPropagation();
    const rect = canvasRef.current?.getBoundingClientRect(); if (!rect) return;
    const start = { x: event.clientX, y: event.clientY, field: { ...field } };
    setSelectedFieldId(field.id);
    const move = (next: PointerEvent) => {
      const dx = (next.clientX - start.x) / rect.width * 100;
      const dy = (next.clientY - start.y) / rect.height * 100;
      updateField(field.id, resize ? {
        width: Math.max(3, Math.min(100 - start.field.x, start.field.width + dx)),
        height: Math.max(2, Math.min(100 - start.field.y, start.field.height + dy)),
      } : {
        x: Math.max(0, Math.min(100 - start.field.width, start.field.x + dx)),
        y: Math.max(0, Math.min(100 - start.field.height, start.field.y + dy)),
      });
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };

  if (!file) return <label className="flex min-h-[420px] cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed border-border-subtle p-10 hover:border-brand/40 hover:bg-brand/5">
    <Upload className="h-10 w-10 text-muted-foreground/60" /><div className="text-center"><p className="font-medium">Upload A PDF</p><p className="mt-1 text-sm text-muted-foreground">Click to browse · Max 20MB</p></div>
    <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={(event) => upload(event.target.files?.[0])} />
  </label>;

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border-subtle bg-surface-secondary px-3 py-2">
      <FileText className="h-4 w-4 text-brand" /><span className="min-w-0 flex-1 truncate text-sm font-medium">{file.name}</span><span className="text-xs text-muted-foreground">{pdf?.numPages || "…"} pages</span>
      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { onFileChange(null); onFieldsChange([]); }}><X className="h-4 w-4" /></Button>
    </div>
    <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
      <div className="space-y-4">
        <div className="space-y-2"><Label>Fields For</Label><Select value={selectedRecipientId} onValueChange={setSelectedRecipientId}><SelectTrigger><SelectValue placeholder="Select recipient" /></SelectTrigger><SelectContent>{participants.map((recipient) => <SelectItem key={recipient.id} value={recipient.id}>{recipient.name} · {recipient.role}</SelectItem>)}</SelectContent></Select></div>
        <div><p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Add Fields</p><div className="grid grid-cols-2 gap-1 lg:grid-cols-1">{(Object.keys(fieldTypeConfig) as FieldType[]).map((type) => { const Icon = iconMap[fieldTypeConfig[type].icon] || PenTool; return <Button key={type} draggable variant="ghost" size="sm" className="justify-start gap-2" onDragStart={(event) => event.dataTransfer.setData("application/x-esign-field", type)} onClick={() => addField(type)}><Icon className="h-4 w-4" />{fieldTypeConfig[type].label}</Button>; })}</div></div>
        {fields.length > 0 && <div><p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Placed ({fields.length})</p><div className="max-h-48 space-y-1 overflow-y-auto">{fields.map((field) => <button key={field.id} onClick={() => { setSelectedFieldId(field.id); setPage(field.page); }} className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs", selectedFieldId === field.id ? "bg-brand/10 text-brand" : "hover:bg-muted")}><span className="min-w-0 flex-1 truncate">{fieldTypeConfig[field.type].label} · {field.recipientName || recipients.find((item) => item.id === field.assignedTo)?.name}</span><Badge variant="outline" className="text-[9px]">P{field.page}</Badge></button>)}</div></div>}
      </div>
      <div className="min-w-0 space-y-3">
        <div className="flex items-center justify-center gap-3"><Button variant="outline" size="icon" className="h-8 w-8" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><ChevronLeft className="h-4 w-4" /></Button><span className="text-sm">Page {page} of {pdf?.numPages || "…"}</span><Button variant="outline" size="icon" className="h-8 w-8" disabled={!pdf || page >= pdf.numPages} onClick={() => setPage((value) => value + 1)}><ChevronRight className="h-4 w-4" /></Button></div>
        <div ref={canvasRef} className="relative mx-auto w-full max-w-[760px] overflow-hidden border border-border-subtle bg-card shadow-sm" style={{ aspectRatio: 1 / ratio }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const type = event.dataTransfer.getData("application/x-esign-field") as FieldType; if (!fieldTypeConfig[type]) return; const rect = event.currentTarget.getBoundingClientRect(); addField(type, { x: (event.clientX - rect.left) / rect.width * 100, y: (event.clientY - rect.top) / rect.height * 100 }); }}>
          {pdf && <PdfCanvas document={pdf} pageNumber={page} onRatio={setRatio} />}
          {fields.filter((field) => field.page === page).map((field) => { const Icon = iconMap[fieldTypeConfig[field.type].icon] || PenTool; const colors = recipientColor(recipients, field.assignedTo); return <div key={field.id} className={cn("absolute flex cursor-move select-none items-center gap-1 rounded border-2 px-1 text-[10px]", colors.field, selectedFieldId === field.id && "z-10 ring-2 ring-brand ring-offset-1")} style={{ left: `${field.x}%`, top: `${field.y}%`, width: `${field.width}%`, height: `${field.height}%`, minHeight: 24 }} onPointerDown={(event) => moveField(event, field)}><Icon className="h-3 w-3 shrink-0" /><span className="truncate">{fieldTypeConfig[field.type].label}</span>{field.required && <span>*</span>}<button aria-label="Resize field" className="absolute bottom-0 right-0 h-3 w-3 cursor-se-resize border-l border-t border-current" onPointerDown={(event) => moveField(event, field, true)} /></div>; })}
        </div>
        {selectedField && <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border-subtle bg-surface-secondary p-3"><span className="text-sm font-medium">{fieldTypeConfig[selectedField.type].label}</span><Badge variant="outline">{recipients.find((item) => item.id === selectedField.assignedTo)?.name}</Badge><Label className="ml-auto flex items-center gap-2 text-xs">Required<Switch checked={selectedField.required} onCheckedChange={(required) => updateField(selectedField.id, { required })} /></Label><Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => { onFieldsChange(fields.filter((field) => field.id !== selectedField.id)); setSelectedFieldId(null); }}><Trash2 className="h-4 w-4" /></Button></div>}
      </div>
    </div>
  </div>;
}
