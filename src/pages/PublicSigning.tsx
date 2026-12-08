import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { SignaturePad } from '@/components/signatures/SignaturePad';
import { SigningPdf } from '@/components/signatures/public/SigningPdf';
import { signingCall } from '@/components/signatures/public/signing-api';
import { fieldComplete, initialValues, signingError, type SigningField, type SigningSession } from '@/components/signatures/public/signing-state';
import { CheckCircle, FileSignature, ArrowRight, Loader2 } from 'lucide-react';

export default function PublicSigning() {
  const { token } = useParams();
  const [session, setSession] = useState<SigningSession | null>(null);
  const [error, setError] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [images, setImages] = useState<Record<string, string>>({});
  const [adopted, setAdopted] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [pdfReady, setPdfReady] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [capture, setCapture] = useState<SigningField | null>(null);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<'signed' | 'declined' | null>(null);
  const [submitError, setSubmitError] = useState('');
  const ready = useCallback((value: boolean) => setPdfReady(value), []);
  useEffect(() => {
    const robots = document.createElement('meta'); robots.name = 'robots'; robots.content = 'noindex, nofollow, noarchive'; document.head.appendChild(robots);
    const referrer = document.createElement('meta'); referrer.name = 'referrer'; referrer.content = 'no-referrer'; document.head.appendChild(referrer);
    let active = true;
    if (!token) { setError('invalid_signing_token'); return; }
    signingCall<SigningSession>('esign-signing-session', { token }).then(data => { if (active) { setSession(data); setValues(initialValues(data)); } }).catch(e => { if (active) setError(e instanceof Error ? e.message : 'load_failed'); });
    return () => { active = false; robots.remove(); referrer.remove(); };
  }, [token]);
  const required = session?.fields.filter(f => f.required) ?? [];
  const count = required.filter(f => fieldComplete(f, values, images)).length;
  const nextField = () => {
    const missing = [...(session?.fields ?? [])].sort((a,b) => a.page - b.page || a.y - b.y || a.x - b.x).filter(f => !fieldComplete(f, values, images));
    const next = missing.find(f => f.required) ?? missing[0];
    if (next) { setActiveId(null); requestAnimationFrame(() => setActiveId(next.id)); }
  };
  const sign = (field: SigningField) => {
    if (adopted[field.type]) setImages(previous => ({ ...previous, [field.id]: adopted[field.type] }));
    else setCapture(field);
  };
  const submit = async (decline = false) => {
    if (!token || busy) return;
    setBusy(true); setSubmitError('');
    try {
      await signingCall(decline ? 'esign-decline' : 'esign-submit', decline ? { token, reason } : { token, consent, values, images });
      setDone(decline ? 'declined' : 'signed'); setDeclineOpen(false);
    } catch (e) { setSubmitError(e instanceof Error ? e.message.replace(/_/g, ' ') : 'Please try again.'); }
    finally { setBusy(false); }
  };
  const state = error ? signingError(error) : null;
  return <div className="min-h-screen bg-surface-secondary text-foreground">
    <header className="border-b border-border bg-card px-4 py-4"><div className="mx-auto flex max-w-[1000px] items-center gap-3"><FileSignature className="h-6 w-6 shrink-0 text-brand" /><span className="min-w-0 break-words font-semibold">{session?.organization_name ?? 'Real Elite'}</span></div></header>
    {state || done ? <main className="mx-auto max-w-xl px-5 py-16 text-center"><CheckCircle className="mx-auto mb-5 h-10 w-10 text-brand" /><h1 className="text-2xl font-semibold">{state?.title ?? (done === 'signed' ? "You're Done" : 'Request Declined')}</h1><p className="mt-4 text-muted-foreground">{state?.message ?? (done === 'signed' ? "You're done — you'll receive a copy by email when all parties have signed." : 'The sender has been informed of your decision.')}</p></main>
      : !session ? <main className="flex justify-center p-16"><Loader2 aria-label="Loading Signing Session" className="h-8 w-8 animate-spin text-brand" /></main>
      : <><main className="mx-auto max-w-[1000px] space-y-5 px-3 py-6 pb-32 sm:px-6"><div><h1 className="break-words text-2xl font-semibold">{session.envelope.title}</h1><p className="mt-2 text-sm text-muted-foreground">{session.recipient.name} · {session.recipient.email}</p>{session.envelope.message && <p className="mt-4 whitespace-pre-wrap break-words">{session.envelope.message}</p>}</div>
        <label className="flex items-start gap-3 border-y border-border py-4 text-sm"><Checkbox aria-label="I agree to use electronic records and signatures" checked={consent} onCheckedChange={v => setConsent(v === true)} className="mt-0.5 !h-4 !w-4 !min-h-0 shrink-0" /><span>I agree to use electronic records and signatures.<span className="mt-1 block text-xs text-muted-foreground">By checking this box and selecting Finish, you consent to sign electronically under ESIGN/UETA. You may decline and ask the sender for a paper copy.</span></span></label>
        <SigningPdf url={session.pdf_url} fields={session.fields} completed={session.completed_fields} values={values} images={images} consent={consent} activeId={activeId} onValue={(id,value) => setValues(v => ({ ...v, [id]: value }))} onSign={sign} onReady={ready} />
      </main><footer className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card px-3 py-3"><div className="mx-auto max-w-[1000px]">{submitError && <p role="alert" className="mb-2 text-sm text-destructive">{submitError}</p>}<div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs tabular-nums text-muted-foreground">{count} / {required.length} Required Fields</span><div className="flex flex-wrap gap-2"><Button variant="ghost" onClick={() => setDeclineOpen(true)} disabled={busy}>Decline</Button><Button variant="outline" disabled={!consent || !pdfReady || busy} onClick={nextField}>{activeId ? 'Next Field' : 'Start'}<ArrowRight className="ml-1 h-4 w-4" /></Button><Button disabled={!consent || !pdfReady || count < required.length || busy} onClick={() => submit()}>{busy ? 'Submitting…' : 'Finish'}</Button></div></div></div></footer></>}
    <Dialog open={!!capture} onOpenChange={open => !open && setCapture(null)}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{capture?.type === 'initials' ? 'Adopt Your Initials' : 'Adopt Your Signature'}</DialogTitle><DialogDescription>Your adopted mark will be used when you select another matching field.</DialogDescription></DialogHeader>{capture && <div className="px-6 py-4"><SignaturePad key={capture.type} signerName={capture.type === 'initials' ? session?.recipient.name.split(/\s+/).map(n => n[0]).join('') : session?.recipient.name} onComplete={result => { setImages(v => ({ ...v, [capture.id]: result.dataUrl })); setAdopted(v => ({ ...v, [capture.type]: result.dataUrl })); setCapture(null); }} /></div>}</DialogContent></Dialog>
    <Dialog open={declineOpen} onOpenChange={setDeclineOpen}><DialogContent><DialogHeader><DialogTitle>Decline To Sign</DialogTitle><DialogDescription>The sender will receive your reason.</DialogDescription></DialogHeader><div className="space-y-4 px-6 py-4"><Textarea aria-label="Reason For Declining" maxLength={2000} value={reason} onChange={e => setReason(e.target.value)} />{submitError && <p role="alert" className="text-destructive">{submitError}</p>}<Button disabled={!reason.trim() || busy} variant="destructive" onClick={() => submit(true)}>Confirm Decline</Button></div></DialogContent></Dialog>
  </div>;
}
