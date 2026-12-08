import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { currentRecipients, recipientLabel } from "./esign-status";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { CheckCircle, Eye, Download, RefreshCw, Link2, Ban, Shield, Loader2, ChevronDown, ChevronUp, PenTool, Save, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useCurrentOrganizationId } from "@/hooks/useOrganizationId";
import { AuditTrail } from "./AuditTrail";
import { SignatureRequest, formatTimeAgo, statusConfig } from "./signature-request-types";
import type { EsignEvent, EsignRecipient, SigningLink } from "./esign-types";
import { invokeEsign } from "./useEsignData";

const dateTime = (value: string | null) => value ? format(new Date(value), "MMM d, yyyy · h:mm a") : "—";

export function RequestDetailDialog({ request, onClose, onChanged, onEmailLinks }: { request: SignatureRequest | null; onClose: () => void; onChanged: () => void; onEmailLinks: (links: SigningLink[]) => void }) {
  const { user } = useAuth();
  const organizationId = useCurrentOrganizationId();
  const [tab, setTab] = React.useState<"details" | "signers" | "audit">("details");
  const [recipientId, setRecipientId] = React.useState("");
  const [busy, setBusy] = React.useState("");
  const [expandedRecipient, setExpandedRecipient] = React.useState<string | null>(null);
  const [voidOpen, setVoidOpen] = React.useState(false);
  const [voidReason, setVoidReason] = React.useState("");
  const [templateOpen, setTemplateOpen] = React.useState(false);
  const [templateName, setTemplateName] = React.useState("");
  const [templateDescription, setTemplateDescription] = React.useState("");
  const [templateCategory, setTemplateCategory] = React.useState("other");
  const eventsQuery = useQuery({
    queryKey: ["esign-events", request?.id], enabled: !!request,
    queryFn: async () => { if (!request) return []; const { data, error } = await supabase.from("esign_events").select("*").eq("envelope_id", request.id).order("created_at", { ascending: false }); if (error) throw error; return (data ?? []) as unknown as EsignEvent[]; },
  });
  React.useEffect(() => { setTab("details"); setRecipientId(""); setExpandedRecipient(null); setTemplateName(request?.documentName || ""); }, [request?.id, request?.documentName]);
  if (!request) return <Dialog open={false} onOpenChange={onClose}><DialogContent /></Dialog>;
  const currentGroup = currentRecipients(request.recipients, request.envelope.signing_order);
  const chosenRecipient = currentGroup.length === 1 ? currentGroup[0].id : recipientId;
  const senderTurn = request.envelope.created_by === user?.id && currentGroup.some(r => r.is_sender);
  const info = statusConfig[request.status]; const Icon = info.icon;
  const events = eventsQuery.data ?? [];
  const manage = async (action: string, extra: Record<string, unknown> = {}) => {
    if (!organizationId) throw new Error("Workspace is still loading");
    setBusy(action);
    try {
      const result = await invokeEsign<{ signing_links?: SigningLink[]; email_not_configured?: boolean; download_url?: string; signing_url?: string }>("esign-manage", { action, organization_id: organizationId, envelope_id: request.id, ...extra });
      if (result.email_not_configured && result.signing_links) onEmailLinks(result.signing_links);
      if (action === "resend" && result.signing_links?.length) onEmailLinks(result.signing_links);
      else if (action === "remind" && !result.email_not_configured) toast.success("Reminder sent");
      else if (action === "resend" && !result.email_not_configured) toast.success("Request resent");
      await eventsQuery.refetch(); onChanged(); return result;
    } finally { setBusy(""); }
  };
  const download = async (document: "original" | "completed" | "certificate") => {
    try { const result = await manage("download", { document }); if (result.download_url) window.open(result.download_url, "_blank", "noopener,noreferrer"); } catch (error) { toast.error(error instanceof Error ? error.message : "Download failed"); }
  };
  const selfSign = async () => { const tab = window.open("about:blank", "_blank"); if (tab) tab.opener = null; try { const result = await manage("self_sign_link"); if (result.signing_url && tab) tab.location.href = result.signing_url; else { tab?.close(); if (result.signing_url) window.location.assign(result.signing_url); } } catch (error) { tab?.close(); toast.error(error instanceof Error ? error.message : "It is not your turn to sign"); } };
  const voidEnvelope = async () => { try { await manage("void", { reason: voidReason }); toast.success("Envelope voided"); setVoidOpen(false); onClose(); } catch (error) { toast.error(error instanceof Error ? error.message : "Void failed"); } };
  const saveTemplate = async () => { try { await manage("save_template", { name: templateName, description: templateDescription, category: templateCategory }); toast.success("Reusable template saved"); setTemplateOpen(false); } catch (error) { toast.error(error instanceof Error ? error.message : "Template could not be saved"); } };
  const openLogs = (recipient: EsignRecipient) => events.filter((event) => event.recipient_id === recipient.id && event.event_type === "viewed");

  return <>
    <Dialog open={!!request} onOpenChange={(open) => !open && onClose()}><DialogContent className="sm:max-w-[760px] max-h-[85vh]">
      <DialogHeader><DialogTitle>{request.documentName}</DialogTitle><DialogDescription>Live signature request details and audit history</DialogDescription></DialogHeader>
      <div className="flex items-center gap-1 border-b border-border-subtle px-6">{(["details", "signers", "audit"] as const).map((item) => <button key={item} className={cn("border-b-2 px-3 py-2 text-sm font-medium", tab === item ? "border-brand text-brand" : "border-transparent text-muted-foreground")} onClick={() => setTab(item)}>{item === "signers" ? `Recipients (${request.recipients.length})` : item === "audit" ? "Audit Trail" : "Details"}</button>)}</div>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
        {tab === "details" && <div className="space-y-4"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline" className={info.color}><Icon className="mr-1 h-3 w-3" />{info.label}</Badge><Badge variant="outline" className="capitalize">{request.envelope.signing_order}</Badge>{request.envelope.self_sign_mode !== "none" && <Badge variant="outline">Self-Sign: {request.envelope.self_sign_mode}</Badge>}<Badge variant="outline"><Eye className="mr-1 h-3 w-3" />{request.viewCount || 0} opens</Badge></div><div className="grid grid-cols-2 gap-4 text-sm"><div><p className="text-muted-foreground">Created</p><p className="font-medium">{dateTime(request.envelope.created_at)}</p></div><div><p className="text-muted-foreground">Sent</p><p className="font-medium">{dateTime(request.envelope.sent_at)}</p></div><div><p className="text-muted-foreground">Completed</p><p className="font-medium">{dateTime(request.envelope.completed_at)}</p></div><div><p className="text-muted-foreground">Expires</p><p className="font-medium">{dateTime(request.envelope.expires_at)}</p></div></div>{request.propertyAddress && <div className="rounded-lg border border-brand/20 bg-brand/5 p-3 text-sm">{request.propertyAddress}</div>}{request.envelope.message && <div><p className="mb-1 text-sm text-muted-foreground">Recipient Message</p><p className="whitespace-pre-wrap rounded-lg bg-surface-secondary p-3 text-sm">{request.envelope.message}</p></div>}{request.recipients.filter(r => r.decline_reason).map(r => <p key={r.id} className="text-sm text-destructive">Declined By {r.name}: {r.decline_reason}</p>)}{request.envelope.void_reason && <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm">Void reason: {request.envelope.void_reason}</div>}</div>}
        {tab === "signers" && <div className="space-y-3">{request.recipients.map((recipient) => <div key={recipient.id} className="rounded-lg border border-border-subtle"><div className="p-3"><div className="flex flex-wrap items-center gap-2"><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{recipient.name}{recipient.is_sender ? " (You)" : ""}</p><p className="truncate text-xs text-muted-foreground">{recipient.email}</p></div><Badge variant="outline" className="capitalize">{recipient.role}</Badge><Badge variant="outline">Step {recipient.routing_order}</Badge><Badge variant="outline">{recipientLabel(recipient)}</Badge></div><div className="mt-3 grid grid-cols-2 gap-2 text-xs text-muted-foreground sm:grid-cols-4"><span>Sent: {dateTime(recipient.sent_at)}</span><span>First Open: {dateTime(recipient.viewed_at)}</span><span>Signed: {dateTime(recipient.signed_at)}</span><span>Last Open: {dateTime(recipient.last_viewed_at)}</span></div>{recipient.role !== "cc" && <Button variant="ghost" size="sm" className="mt-2 gap-2 px-0" onClick={() => setExpandedRecipient(expandedRecipient === recipient.id ? null : recipient.id)}><Eye className="h-3.5 w-3.5" />{recipient.view_count || 0} Opens{expandedRecipient === recipient.id ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}</Button>}</div>{expandedRecipient === recipient.id && <div className="max-h-52 space-y-2 overflow-y-auto border-t border-border-subtle bg-surface-secondary p-3">{openLogs(recipient).length === 0 ? <p className="text-xs text-muted-foreground">No opens recorded yet.</p> : openLogs(recipient).map((event) => <div key={event.id} className="rounded-md bg-card p-2 text-xs"><p className="font-medium">{dateTime(event.created_at)}</p><p className="text-muted-foreground">IP: {event.ip || "Unknown"}</p><p className="break-words text-muted-foreground">{event.user_agent || "Unknown device"}</p></div>)}</div>}</div>)}</div>}
        {tab === "audit" && (eventsQuery.isLoading ? <Loader2 className="mx-auto h-6 w-6 animate-spin" /> : <AuditTrail events={events.map((event) => { const recipient = request.recipients.find((item) => item.id === event.recipient_id); return { id: event.id, timestamp: new Date(event.created_at), action: event.event_type, actor: recipient?.name || event.actor_email || "System", actorEmail: event.actor_email || undefined, details: Object.keys(event.metadata || {}).length ? JSON.stringify(event.metadata) : undefined, ipAddress: event.ip || undefined }; })} />)}
      </div>
      <DialogFooter className="flex-wrap gap-1.5">
        {request.status === "draft" && <Badge variant="outline">Open Edit Draft from the request card to continue.</Badge>}
        {request.status === "pending" && <>{currentGroup.length > 1 && <Select value={recipientId} onValueChange={setRecipientId}><SelectTrigger className="w-full"><SelectValue placeholder="Choose Recipient For Link / Resend" /></SelectTrigger><SelectContent>{currentGroup.map(r => <SelectItem key={r.id} value={r.id}>{r.name} · {r.email}</SelectItem>)}</SelectContent></Select>}{request.envelope.self_sign_mode === "manual" && senderTurn && <Button size="sm" className="gap-2" onClick={selfSign} disabled={!!busy}><PenTool className="h-4 w-4" /> Sign Now</Button>}<Button variant="outline" size="sm" className="gap-2" onClick={() => manage("resend", { recipient_id: chosenRecipient }).catch((error) => toast.error(error.message))} disabled={!!busy || !chosenRecipient}><Link2 className="h-4 w-4" /> Copy Fresh Link</Button><Button variant="outline" size="sm" className="gap-2" onClick={() => manage("resend", { recipient_id: chosenRecipient }).catch((error) => toast.error(error.message))} disabled={!!busy || !chosenRecipient}><RefreshCw className="h-4 w-4" /> Resend</Button><Button variant="outline" size="sm" className="gap-2" onClick={() => manage("remind").catch((error) => toast.error(error.message))} disabled={!!busy}><Send className="h-4 w-4" /> Remind</Button><Button variant="outline" size="sm" className="gap-2" onClick={() => setVoidOpen(true)}><Ban className="h-4 w-4" /> Void</Button></>}
        <Button variant="outline" size="sm" className="gap-2" onClick={() => download("original")} disabled={!!busy}><Download className="h-4 w-4" /> Original</Button>
        {request.status === "signed" && <><Button size="sm" className="gap-2" onClick={() => download("completed")} disabled={!!busy}><Download className="h-4 w-4" /> Signed PDF</Button><Button variant="outline" size="sm" className="gap-2" onClick={() => download("certificate")} disabled={!!busy}><Shield className="h-4 w-4" /> Certificate</Button></>}
        <Button variant="outline" size="sm" className="gap-2" onClick={() => setTemplateOpen(true)}><Save className="h-4 w-4" /> Save As Template</Button>
      </DialogFooter>
    </DialogContent></Dialog>
    <Dialog open={voidOpen} onOpenChange={setVoidOpen}><DialogContent><DialogHeader><DialogTitle>Void Signature Request</DialogTitle><DialogDescription>All signing links will stop working and recipients will be notified.</DialogDescription></DialogHeader><div className="px-6"><Label>Reason</Label><Textarea value={voidReason} onChange={(event) => setVoidReason(event.target.value)} className="mt-2" placeholder="Why is this request being voided?" /></div><DialogFooter><Button variant="outline" onClick={() => setVoidOpen(false)}>Cancel</Button><Button variant="destructive" disabled={!voidReason.trim() || busy === "void"} onClick={voidEnvelope}>Void Request</Button></DialogFooter></DialogContent></Dialog>
    <Dialog open={templateOpen} onOpenChange={setTemplateOpen}><DialogContent><DialogHeader><DialogTitle>Save As Template</DialogTitle><DialogDescription>Reuse this PDF, field positions, routing steps, and role placeholders.</DialogDescription></DialogHeader><div className="space-y-3 px-6"><div><Label>Template Name</Label><Input value={templateName} onChange={(event) => setTemplateName(event.target.value)} /></div><div><Label>Description</Label><Textarea value={templateDescription} onChange={(event) => setTemplateDescription(event.target.value)} /></div><div><Label>Category</Label><Input value={templateCategory} onChange={(event) => setTemplateCategory(event.target.value)} placeholder="lease/rental_agreement" /></div></div><DialogFooter><Button variant="outline" onClick={() => setTemplateOpen(false)}>Cancel</Button><Button onClick={saveTemplate} disabled={!templateName.trim() || busy === "save_template"}>Save Template</Button></DialogFooter></DialogContent></Dialog>
  </>;
}
