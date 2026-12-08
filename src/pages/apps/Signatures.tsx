import * as React from "react";
import { differenceInHours } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import { PageLayout, PageHeader } from "@/components/layout/page-layout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, PenTool, Send, TrendingUp, Layers, Loader2, Signature } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { TemplateLibrary } from "@/components/signatures/TemplateLibrary";
import { SignatureRequestCard } from "@/components/signatures/SignatureRequestCard";
import { SendFlowDialog } from "@/components/signatures/SendFlowDialog";
import { RequestDetailDialog } from "@/components/signatures/RequestDetailDialog";
import { MySignatureDialog } from "@/components/signatures/MySignatureDialog";
import { SigningLinksDialog } from "@/components/signatures/SigningLinksDialog";
import { useEsignData, invokeEsign } from "@/components/signatures/useEsignData";
import type { SignatureRequest } from "@/components/signatures/signature-request-types";
import type { EsignTemplate, SigningLink } from "@/components/signatures/esign-types";
import { useCurrentOrganizationId } from "@/hooks/useOrganizationId";

export default function Signatures() {
  const organizationId = useCurrentOrganizationId();
  const queryClient = useQueryClient();
  const requestsQuery = useEsignData();
  const requests = React.useMemo(() => requestsQuery.data ?? [], [requestsQuery.data]);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [activeStatusFilter, setActiveStatusFilter] = React.useState("all");
  const [selectedRequestId, setSelectedRequestId] = React.useState<string | null>(null);
  const [pageView, setPageView] = React.useState<"requests" | "templates">("requests");
  const [sendOpen, setSendOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<SignatureRequest | null>(null);
  const [template, setTemplate] = React.useState<EsignTemplate | null>(null);
  const [signatureOpen, setSignatureOpen] = React.useState(false);
  const [emailLinks, setEmailLinks] = React.useState<SigningLink[]>([]);
  React.useEffect(() => {
    if (!organizationId) return;
    let active = true;
    void invokeEsign<{ reminded: number; expired: number }>("esign-manage", { action: "process_due", organization_id: organizationId })
      .then(result => { if (active && (result.reminded || result.expired)) void queryClient.invalidateQueries({ queryKey: ["esign-envelopes", organizationId] }); })
      .catch(() => { /* Quiet fallback; server-side throttling prevents duplicate processing. */ });
    return () => { active = false; };
  }, [organizationId, queryClient]);
  const selectedRequest = requests.find((request) => request.id === selectedRequestId) ?? null;
  const filteredRequests = requests.filter((request) => {
    const matchesSearch = `${request.documentName} ${request.recipients.map((recipient) => `${recipient.name} ${recipient.email}`).join(" ")}`.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesSearch && (activeStatusFilter === "all" || (activeStatusFilter === "closed" ? ["voided", "expired"].includes(request.status) : request.status === activeStatusFilter));
  });
  const stats = {
    outForSignature: requests.filter((request) => request.status === "pending").length,
    expiringSoon: requests.filter((request) => request.status === "pending" && request.expiresAt && differenceInHours(request.expiresAt, new Date()) <= 48).length,
    needsFollowUp: requests.filter((request) => request.status === "pending" && request.viewedAt && !request.signedAt).length,
    completionRate: requests.length ? Math.round(requests.filter((request) => request.status === "signed").length / Math.max(requests.filter((request) => request.status !== "draft").length, 1) * 100) : 0,
  };
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["esign-envelopes", organizationId] }),
      queryClient.invalidateQueries({ queryKey: ["esign-templates", organizationId] }),
      queryClient.invalidateQueries({ queryKey: ["esign-events"] }),
    ]);
  };
  const openNew = () => { setDraft(null); setTemplate(null); setSendOpen(true); };
  const closeSend = () => { setSendOpen(false); setDraft(null); setTemplate(null); };
  const action = async (kind: "remind" | "resend" | "void" | "download", request: SignatureRequest) => {
    if (kind === "void" || kind === "resend") return setSelectedRequestId(request.id);
    if (!organizationId) return;
    try {
      const result = await invokeEsign<{ signing_links?: SigningLink[]; email_not_configured?: boolean; download_url?: string }>("esign-manage", { action: kind, organization_id: organizationId, envelope_id: request.id, ...(kind === "download" ? { document: request.status === "signed" ? "completed" : "original" } : {}) });
      if (result.email_not_configured && result.signing_links) setEmailLinks(result.signing_links);
      if (kind === "remind" && !result.email_not_configured) toast.success("Reminder sent");
      if (kind === "download" && result.download_url) window.open(result.download_url, "_blank", "noopener,noreferrer");
      await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Action failed"); }
  };

  return <>
    <PageLayout>
      <PageHeader title="Digital Signatures" description="Send, track, and complete deal paperwork">
        <div className="flex items-center gap-2"><Button variant="outline" className="gap-2" onClick={() => setSignatureOpen(true)}><Signature className="h-4 w-4" /> My Signature</Button><Button className="gap-2" onClick={openNew}><Send className="h-4 w-4" /> Send For Signature</Button></div>
      </PageHeader>
      <div className="mb-6 flex items-center gap-2">{[{ value: "requests" as const, label: "Requests", icon: PenTool }, { value: "templates" as const, label: "Templates", icon: Layers }].map((tab) => <Button key={tab.value} size="sm" variant={pageView === tab.value ? "default" : "outline"} onClick={() => setPageView(tab.value)} className="gap-1.5"><tab.icon className="h-4 w-4" />{tab.label}</Button>)}</div>
      {pageView === "requests" && <>
        <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4"><Card padding="md" className="text-center"><p className="text-2xl font-bold">{stats.outForSignature}</p><p className="text-sm text-muted-foreground">Out For Signature</p></Card><Card padding="md" className="text-center"><p className={cn("text-2xl font-bold", stats.expiringSoon ? "text-destructive" : "text-foreground")}>{stats.expiringSoon}</p><p className="text-sm text-muted-foreground">Expiring Soon</p><p className="text-xs text-muted-foreground/70">Next 48h</p></Card><Card padding="md" className="text-center"><p className={cn("text-2xl font-bold", stats.needsFollowUp ? "text-warning" : "text-foreground")}>{stats.needsFollowUp}</p><p className="text-sm text-muted-foreground">Needs Follow-Up</p><p className="text-xs text-muted-foreground/70">Viewed, not signed</p></Card><Card padding="md" className="text-center"><div className="flex items-center justify-center gap-1"><p className="text-2xl font-bold text-success">{stats.completionRate}%</p><TrendingUp className="h-4 w-4 text-success" /></div><p className="text-sm text-muted-foreground">Completion Rate</p></Card></div>
        <div className="mb-6 flex flex-col gap-4 sm:flex-row"><div className="flex flex-wrap gap-2">{[{ value: "all", label: "All" }, { value: "pending", label: "Out For Signature" }, { value: "signed", label: "Completed" }, { value: "declined", label: "Declined" }, { value: "closed", label: "Voided / Expired" }, { value: "draft", label: "Drafts" }].map((tab) => <Button key={tab.value} size="sm" variant={activeStatusFilter === tab.value ? "default" : "outline"} onClick={() => setActiveStatusFilter(tab.value)}>{tab.label}</Button>)}</div><div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Search requests..." value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} className="w-full pl-10 sm:w-64" /></div></div>
        {requestsQuery.isLoading ? <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-brand" /></div> : requestsQuery.isError ? <Card padding="lg" className="text-center"><p className="font-medium text-destructive">Signature requests could not be loaded</p><Button variant="outline" className="mt-3" onClick={() => requestsQuery.refetch()}>Try Again</Button></Card> : <div className="space-y-3">{filteredRequests.map((request) => <SignatureRequestCard key={request.id} request={request} onSelect={(item) => setSelectedRequestId(item.id)} onEdit={(item) => { setTemplate(null); setDraft(item); setSendOpen(true); }} onAction={action} />)}{filteredRequests.length === 0 && <div className="flex flex-col items-center justify-center py-16 text-center"><PenTool className="mb-4 h-12 w-12 text-muted-foreground/50" /><h3 className="mb-1 font-medium">No Signature Requests</h3><p className="mb-4 text-sm text-muted-foreground">{searchQuery ? "Try adjusting your search terms" : "Send your first document for signature"}</p>{!searchQuery && <Button onClick={openNew} className="gap-2"><Send className="h-4 w-4" /> Send For Signature</Button>}</div>}</div>}
      </>}
      {pageView === "templates" && <TemplateLibrary onSelectTemplate={(item) => { setDraft(null); setTemplate(item); setSendOpen(true); }} />}
    </PageLayout>
    <SendFlowDialog key={draft?.id || template?.id || (sendOpen ? "new" : "closed")} isOpen={sendOpen} onClose={closeSend} onSaved={async () => { setPageView("requests"); await refresh(); }} draft={draft} template={template} onEmailLinks={setEmailLinks} />
    <RequestDetailDialog request={selectedRequest} onClose={() => setSelectedRequestId(null)} onChanged={refresh} onEmailLinks={setEmailLinks} />
    <MySignatureDialog open={signatureOpen} onClose={() => setSignatureOpen(false)} />
    <SigningLinksDialog links={emailLinks} open={emailLinks.length > 0} onClose={() => setEmailLinks([])} />
  </>;
}
