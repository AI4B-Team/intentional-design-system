import { useEffect, useRef, useState } from 'react';
import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { fieldComplete, type SigningField } from './signing-state';
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

function Page({ pdf, number, children }: { pdf: PDFDocumentProxy; number: number; children: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState(792 / 612);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let render: ReturnType<pdfjs.PDFPageProxy['render']> | undefined;
    pdf.getPage(number).then(async page => {
      if (!active || !canvas.current) return;
      const viewport = page.getViewport({ scale: 1.4 });
      setRatio(viewport.height / viewport.width);
      const context = canvas.current.getContext('2d');
      if (!context) throw new Error('canvas_unavailable');
      canvas.current.width = viewport.width; canvas.current.height = viewport.height;
      render = page.render({ canvas: canvas.current, canvasContext: context, viewport });
      await render.promise;
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; render?.cancel(); };
  }, [pdf, number]);
  return <section aria-label={`Document Page ${number}`} className="relative mx-auto w-full max-w-[850px] border border-border bg-card shadow-sm" style={{ aspectRatio: 1 / ratio }}>
    <canvas ref={canvas} className="block h-auto w-full" />{failed && <p role="alert">Page could not be rendered. Please reopen your link.</p>}{children}
  </section>;
}

export function SigningPdf({ url, fields, completed, values, images, consent, activeId, onValue, onSign, onReady }: {
  url: string; fields: SigningField[]; completed: SigningField[]; values: Record<string, string>; images: Record<string, string>;
  consent: boolean; activeId: string | null; onValue: (id: string, value: string) => void; onSign: (field: SigningField) => void; onReady: (ready: boolean) => void;
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const task = pdfjs.getDocument({ url });
    task.promise.then(doc => { if (active) { setPdf(doc); onReady(true); } }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; void task.destroy(); };
  }, [url, onReady]);
  useEffect(() => { if (activeId) document.getElementById(`field-${activeId}`)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' }); }, [activeId]);
  if (failed) return <p role="alert" className="p-6 text-destructive">The PDF could not be loaded. Reopen your signing link to refresh access.</p>;
  if (!pdf) return <p className="p-6 text-center text-muted-foreground">Loading Document…</p>;
  return <div className="space-y-5">{Array.from({ length: pdf.numPages }, (_, i) => i + 1).map(number => <Page key={number} pdf={pdf} number={number}>
    {completed.filter(f => f.page === number).map(f => <div key={f.id} title={`${f.recipient?.name ?? 'Recipient'} — Signed`} className="absolute overflow-hidden text-xs text-foreground" style={{ left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.width * 100}%`, height: `${f.height * 100}%` }}>
      {f.image_url ? <img src={f.image_url} alt={`${f.recipient?.name ?? 'Recipient'} ${f.type}`} className="h-full w-full object-contain" /> : f.type === 'checkbox' ? (f.value === 'true' ? '✓' : '') : f.value}
    </div>)}
    {fields.filter(f => f.page === number).map(f => {
      const image = f.type === 'signature' || f.type === 'initials';
      const label = `${f.label || f.type.replace(/_/g, ' ')}${f.required ? ' (Required)' : ''}`;
      return <div id={`field-${f.id}`} key={f.id} className={cn('absolute flex items-center overflow-hidden border border-brand bg-brand/10 text-brand', activeId === f.id && 'z-10 ring-2 ring-brand ring-offset-2', fieldComplete(f, values, images) && 'border-success bg-success/10')} style={{ left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.width * 100}%`, height: `${f.height * 100}%` }}>
        {image ? <Button aria-label={label} variant="ghost" className="h-full min-h-0 w-full overflow-hidden rounded-none p-0 text-xs" disabled={!consent} onClick={() => onSign(f)}>{images[f.id] ? <img src={images[f.id]} alt={`Your ${f.type}`} className="h-full w-full object-contain" /> : f.type === 'signature' ? 'Sign' : 'Initial'}</Button>
          : f.type === 'checkbox' ? <Checkbox aria-label={label} disabled={!consent} checked={values[f.id] === 'true'} onCheckedChange={v => onValue(f.id, String(v === true))} className="mx-auto !h-3 !w-3 !min-h-0 !min-w-0 shrink-0" />
          : <Input aria-label={label} title={label} value={values[f.id] ?? ''} readOnly={f.type === 'date_signed'} disabled={!consent} maxLength={5000} onChange={e => onValue(f.id, e.target.value)} className="h-full min-h-0 rounded-none border-0 bg-transparent p-0.5 !text-[10px]" />}
      </div>;
    })}
  </Page>)}</div>;
}
