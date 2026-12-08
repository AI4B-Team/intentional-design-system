import { useQuery } from "@tanstack/react-query";
import { Award, Download, FileSignature, Loader2 } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { invokeEsign } from "@/components/signatures/useEsignData";
import { triggerDownload } from "./DocumentDialogs";

export function useCompletedEnvelopes(organizationId: string | undefined) {
  return useQuery({
    queryKey: ["documents", organizationId, "signed-contracts"],
    enabled: !!organizationId,
    queryFn: async () => {
      const { data, error } = await supabase.from("esign_envelopes").select("id,title,completed_at,updated_at,completed_pdf_path,certificate_pdf_path")
        .eq("organization_id", organizationId!).eq("status", "completed").order("completed_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Read-only view of completed e-sign envelopes; files stay in e-sign storage and download through esign-manage. */
export function SignedContractsView({ organizationId, query }: { organizationId: string; query: string }) {
  const { data, isLoading, error, refetch } = useCompletedEnvelopes(organizationId);
  const download = async (envelopeId: string, title: string, document: "completed" | "certificate") => {
    try {
      const r = await invokeEsign<{ download_url: string }>("esign-manage", { action: "download", organization_id: organizationId, envelope_id: envelopeId, document });
      // Ask storage to serve it as an attachment so the browser stays on this page.
      const name = `${title.replace(/[^\w\- ]+/g, "").trim() || "contract"}${document === "certificate" ? " - Certificate" : ""}.pdf`;
      triggerDownload(`${r.download_url}${r.download_url.includes("?") ? "&" : "?"}download=${encodeURIComponent(name)}`);
    } catch (e) { toast.error("Download Failed", { description: (e as Error).message }); }
  };
  if (isLoading) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading" /></div>;
  if (error) return <div className="text-center py-12 space-y-3"><p className="text-sm text-destructive">Couldn't Load Signed Contracts</p><Button variant="outline" size="sm" onClick={() => refetch()}>Try Again</Button></div>;
  const rows = (data ?? []).filter((e) => !query.trim() || e.title.toLowerCase().includes(query.trim().toLowerCase()));
  if (!rows.length) return (
    <div className="text-center py-16"><FileSignature className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
      <p className="font-medium text-foreground">No Signed Contracts Yet</p>
      <p className="text-sm text-muted-foreground">Completed E-Signature Requests Show Up Here Automatically.</p></div>
  );
  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-card" aria-label="Signed Contracts">
      {rows.map((e) => (
        <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <FileSignature className="h-5 w-5 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium truncate">{e.title}</p>
            <p className="text-xs text-muted-foreground tabular-nums">Completed {format(new Date(e.completed_at ?? e.updated_at), "MMM dd, yyyy")}</p>
          </div>
          <Button size="sm" variant="outline" disabled={!e.completed_pdf_path} onClick={() => download(e.id, e.title, "completed")}><Download className="h-4 w-4" />Signed PDF</Button>
          <Button size="sm" variant="ghost" disabled={!e.certificate_pdf_path} onClick={() => download(e.id, e.title, "certificate")}><Award className="h-4 w-4" />Certificate</Button>
        </li>
      ))}
    </ul>
  );
}
