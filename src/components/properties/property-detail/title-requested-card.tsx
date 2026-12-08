import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { format, parseISO } from "date-fns";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ClipboardCheck, Edit, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useOrganization } from "@/contexts/OrganizationContext";
import type { TitleReport } from "@/hooks/useTitleReports";

const BUCKET = "org-documents";

/** Opens a title report file through a 5-minute signed link (files stay private). */
export async function openTitleFile(path: string) {
  if (/^https?:\/\//.test(path)) {
    window.open(path, "_blank", "noopener");
    return;
  }
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 300);
  if (error || !data) {
    toast.error("Couldn't open the report file");
    return;
  }
  window.open(data.signedUrl, "_blank", "noopener");
}

export function TitleRequestedCard({ report, propertyAddress, onEnterManually }: { report: TitleReport; propertyAddress: string; onEnterManually: () => void }) {
  const { organization } = useOrganization();
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const upload = async (file: File) => {
    if (!organization) return;
    setUploading(true);
    try {
      const path = `${organization.id}/${crypto.randomUUID()}/${file.name.replace(/[^\w.\- ]+/g, "_")}`;
      const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined });
      if (upErr) throw upErr;
      const { error } = await supabase
        .from("title_reports")
        .update({ report_url: path, status: "received", received_at: new Date().toISOString() })
        .eq("id", report.id);
      if (error) {
        await supabase.storage.from(BUCKET).remove([path]);
        throw error;
      }
      qc.invalidateQueries({ queryKey: ["title-report", report.property_id] });
      qc.invalidateQueries({ queryKey: ["title-reports"] });
      toast.success("Title report uploaded", { description: "Enter the key findings so they show here." });
    } catch (e) {
      toast.error("Upload failed", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto py-8">
      <Card variant="default" padding="lg" className="space-y-4">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-full bg-info/10 flex items-center justify-center">
            <ClipboardCheck className="h-6 w-6 text-info" />
          </div>
          <div>
            <h2 className="text-h3 font-semibold text-content">Title Order Saved</h2>
            <p className="text-small text-content-secondary">Send it to your title company, then upload the report they return.</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 text-small">
          <div><p className="text-content-tertiary">Property</p><p className="text-content">{propertyAddress}</p></div>
          <div><p className="text-content-tertiary">Report Type</p><p className="text-content capitalize">{report.report_type}</p></div>
          <div><p className="text-content-tertiary">Ordered</p><p className="text-content tabular-nums">{report.ordered_at ? format(parseISO(report.ordered_at), "MMM d, yyyy") : "—"}</p></div>
          <div><p className="text-content-tertiary">Status</p><p className="text-content">{report.report_url ? "Report Received" : "Awaiting Report"}</p></div>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,image/*,.doc,.docx"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) upload(f);
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" icon={<Upload />} onClick={() => inputRef.current?.click()} disabled={uploading || !organization}>
            {uploading ? "Uploading…" : report.report_url ? "Replace Report" : "Upload Title Report"}
          </Button>
          {report.report_url && <Button variant="secondary" onClick={() => openTitleFile(report.report_url!)}>View Report</Button>}
          <Button variant="secondary" icon={<Edit />} onClick={onEnterManually}>Enter Results Manually</Button>
        </div>
      </Card>
    </div>
  );
}
