import * as React from "react";
import { PDFDocument } from "pdf-lib";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, FileText, Layers, Plus, Send, Upload, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useCurrentOrganizationId } from "@/hooks/useOrganizationId";
import type { EsignTemplate } from "./esign-types";

const categories = [
  { value: "purchase_agreement", label: "Purchase Agreement" }, { value: "assignment", label: "Assignment" },
  { value: "lease/rental_agreement", label: "Lease / Rental Agreement" }, { value: "loi", label: "Letter Of Intent" },
  { value: "other", label: "Other" },
];
const categoryLabel = (value: string) => categories.find((item) => item.value === value)?.label || value.replace(/_/g, " ");

interface TemplateLibraryProps { onSelectTemplate: (template: EsignTemplate) => void; compact?: boolean }

export function TemplateLibrary({ onSelectTemplate, compact = false }: TemplateLibraryProps) {
  const { user } = useAuth();
  const organizationId = useCurrentOrganizationId();
  const queryClient = useQueryClient();
  const [search, setSearch] = React.useState("");
  const [activeCategory, setActiveCategory] = React.useState("all");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [preview, setPreview] = React.useState<EsignTemplate | null>(null);
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState("purchase_agreement");
  const [file, setFile] = React.useState<File | null>(null);
  const [saving, setSaving] = React.useState(false);
  const templatesQuery = useQuery({
    queryKey: ["esign-templates", organizationId], enabled: !!organizationId,
    queryFn: async () => {
      if (!organizationId) return [];
      const { data, error } = await supabase.from("esign_templates").select("*").eq("organization_id", organizationId).order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((template) => ({ ...template, fields: Array.isArray(template.fields) ? template.fields : [], roles: Array.isArray(template.roles) ? template.roles : [] })) as unknown as EsignTemplate[];
    },
  });
  const filtered = (templatesQuery.data ?? []).filter((template) => (activeCategory === "all" || template.category === activeCategory) && `${template.name} ${template.description || ""}`.toLowerCase().includes(search.toLowerCase()));

  const createTemplate = async () => {
    if (!user || !organizationId || !file || !name.trim()) return toast.error("Enter a template name and choose a PDF");
    try {
      setSaving(true);
      if (file.size > 25 * 1024 * 1024) throw new Error("PDF must be 25MB or smaller");
      const pdf = await PDFDocument.load(await file.arrayBuffer());
      if (pdf.getPageCount() > 200) throw new Error("PDFs must have at most 200 pages");
      const id = crypto.randomUUID();
      const path = `${organizationId}/templates/${id}/original.pdf`;
      const { error: uploadError } = await supabase.storage.from("esign-documents").upload(path, file, { contentType: "application/pdf" });
      if (uploadError) throw uploadError;
      const { error } = await supabase.from("esign_templates").insert({ id, organization_id: organizationId, created_by: user.id, name: name.trim(), description: description.trim() || null, category, source_pdf_path: path, page_count: pdf.getPageCount(), fields: [], roles: [] });
      if (error) throw error;
      toast.success("Template saved"); setCreateOpen(false); setName(""); setDescription(""); setFile(null);
      await queryClient.invalidateQueries({ queryKey: ["esign-templates", organizationId] });
    } catch (error) { toast.error(error instanceof Error ? error.message : "Template could not be saved"); } finally { setSaving(false); }
  };

  return <div className="space-y-4">
    <div className="flex flex-col gap-3 sm:flex-row"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Search templates..." value={search} onChange={(event) => setSearch(event.target.value)} className="pl-10" /></div><Select value={activeCategory} onValueChange={setActiveCategory}><SelectTrigger className="sm:w-56"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All Categories</SelectItem>{categories.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select><Button className="gap-2" onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Upload Template</Button></div>
    {templatesQuery.isLoading ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-brand" /></div> : <div className={`grid gap-4 ${compact ? "grid-cols-1" : "md:grid-cols-2 lg:grid-cols-3"}`}>
      {filtered.map((template) => <Card key={template.id} padding="md" className="group flex cursor-pointer flex-col hover:shadow-md" onClick={() => setPreview(template)}>
        <div className="mb-3 flex items-start gap-2"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10"><FileText className="h-4 w-4 text-primary" /></div><div className="min-w-0"><h4 className="truncate text-sm font-semibold">{template.name}</h4><Badge variant="outline" className="mt-1 text-[10px]">{categoryLabel(template.category)}</Badge></div></div>
        <p className="mb-3 line-clamp-2 flex-1 text-xs text-muted-foreground">{template.description || "Reusable PDF with recipient fields and role placeholders."}</p>
        <div className="mt-auto flex items-center gap-3 border-t border-border-subtle pt-3 text-xs text-muted-foreground"><span className="flex items-center gap-1"><Layers className="h-3 w-3" />{template.fields.length} fields</span><span>{template.page_count} pages</span><span>{template.roles.length} roles</span></div>
      </Card>)}
      <Card padding="md" className="flex min-h-[180px] cursor-pointer flex-col items-center justify-center border-2 border-dashed hover:bg-surface-secondary" onClick={() => setCreateOpen(true)}><Plus className="mb-2 h-8 w-8 text-muted-foreground/50" /><p className="text-sm font-medium text-muted-foreground">Upload PDF Template</p><p className="text-xs text-muted-foreground/70">Purchase, lease, assignment, LOI, or other</p></Card>
    </div>}
    {!templatesQuery.isLoading && filtered.length === 0 && <div className="py-8 text-center text-sm text-muted-foreground">No templates match this search.</div>}

    <Dialog open={createOpen} onOpenChange={setCreateOpen}><DialogContent><DialogHeader><DialogTitle>Create PDF Template</DialogTitle><DialogDescription>Upload a real PDF. You can add recipient fields after choosing Use Template, then save the configured envelope as a reusable template.</DialogDescription></DialogHeader><div className="space-y-4 px-6"><div className="space-y-2"><Label>Template Name</Label><Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Lease Agreement" /></div><div className="space-y-2"><Label>Description</Label><Textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Reusable rental agreement for residential properties" /></div><div className="space-y-2"><Label>Category</Label><Select value={category} onValueChange={setCategory}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{categories.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select></div><label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border-subtle p-6 text-sm hover:border-brand/40"><Upload className="h-5 w-5 text-brand" />{file ? file.name : "Choose PDF"}<input type="file" accept="application/pdf,.pdf" className="hidden" onChange={(event) => setFile(event.target.files?.[0] || null)} /></label></div><DialogFooter><Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button><Button onClick={createTemplate} disabled={saving} className="gap-2">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Save Template</Button></DialogFooter></DialogContent></Dialog>

    <Dialog open={!!preview} onOpenChange={(open) => !open && setPreview(null)}><DialogContent>{preview && <><DialogHeader><DialogTitle>{preview.name}</DialogTitle><DialogDescription>{preview.description || categoryLabel(preview.category)}</DialogDescription></DialogHeader><div className="grid grid-cols-3 gap-3 px-6"><div className="rounded-lg bg-surface-secondary p-3 text-center"><p className="text-lg font-bold">{preview.page_count}</p><p className="text-xs text-muted-foreground">Pages</p></div><div className="rounded-lg bg-surface-secondary p-3 text-center"><p className="text-lg font-bold">{preview.fields.length}</p><p className="text-xs text-muted-foreground">Fields</p></div><div className="rounded-lg bg-surface-secondary p-3 text-center"><p className="text-lg font-bold">{preview.roles.length}</p><p className="text-xs text-muted-foreground">Roles</p></div></div>{preview.roles.length > 0 && <div className="px-6"><p className="mb-2 text-sm font-semibold">Recipient Roles</p>{preview.roles.map((role) => <div key={role.key} className="flex justify-between border-b border-border-subtle py-2 text-sm"><span>{role.label}</span><Badge variant="outline">Step {role.routing_order} · {role.role}</Badge></div>)}</div>}<DialogFooter><Button variant="outline" onClick={() => setPreview(null)}>Close</Button><Button className="gap-2" onClick={() => { onSelectTemplate(preview); setPreview(null); }}><Send className="h-4 w-4" /> Use Template</Button></DialogFooter></>}</DialogContent></Dialog>
  </div>;
}
