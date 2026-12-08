import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, ChevronRight, DollarSign, FileSignature, FolderOpen, Home, LayoutGrid, List, Loader2, MapPin, Plus, Search, SlidersHorizontal } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageLayout } from "@/components/layout/page-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useOrganization } from "@/contexts/OrganizationContext";
import { POFManager } from "@/components/documents/POFManager";
import { FolderCard } from "@/components/documents/FolderCard";
import { iconForFolder, type FolderTile } from "@/components/documents/folder-meta";
import { DocumentList } from "@/components/documents/DocumentList";
import { UploadZone } from "@/components/documents/UploadZone";
import { ConfirmDialog, PickerDialog, TextPromptDialog } from "@/components/documents/DocumentDialogs";
import { folderPathLabel, useFileActions } from "@/components/documents/FileActions";
import { SignedContractsView, useCompletedEnvelopes } from "@/components/documents/SignedContractsView";
import { PendingCustomizationBanner } from "@/components/documents/PendingCustomizationBanner";
import { useDocumentFiles, useDocumentFolders, useDocumentMutations, useFolderStats, useLinkOptions, type FolderRow } from "@/hooks/useDocuments";
import { descendantIds, folderPath, friendlyDocumentError, hasActiveFilters, matchesDocumentFilters, normalizeFolderName, type DocumentKind, type FolderColor } from "@/lib/documents";

const VIRTUAL = { properties: "properties", pof: "pof", signed: "signed" } as const;
const ALL = "all";

export default function Documents() {
  const { organization } = useOrganization();
  const orgId = organization?.id;
  const [params, setParams] = useSearchParams();
  const current = params.get("folder");
  const query = params.get("q") ?? "";
  const filterProperty = params.get("property");
  const filterContact = params.get("contact");
  const filterKind = (params.get("type") as DocumentKind | null) ?? null;
  const viewMode = params.get("view") === "list" ? "list" : "grid";
  const [showFilters, setShowFilters] = React.useState(Boolean(filterProperty || filterContact || filterKind));

  const setParam = (patch: Record<string, string | null>) => setParams((p) => {
    const n = new URLSearchParams(p);
    for (const [k, v] of Object.entries(patch)) { if (v) n.set(k, v); else n.delete(k); }
    return n;
  }, { replace: "q" in patch });
  const openFolder = (id: string | null) => setParam({ folder: id });
  const openTemplates = async () => {
    const t = allFolders.find((f) => f.parent_id === null && !f.property_id && f.name.toLowerCase() === "templates");
    if (t) return openFolder(t.id);
    try { await m.createFolder.mutateAsync({ name: "Templates", parentId: null }); const { data } = await supabase.from("document_folders").select("id").eq("organization_id", organization!.id).is("parent_id", null).eq("name", "Templates").maybeSingle(); if (data) openFolder(data.id); }
    catch (e) { toast.error("Couldn't Open Templates", { description: friendlyDocumentError(e) }); }
  };

  const folders = useDocumentFolders();
  const stats = useFolderStats();
  const files = useDocumentFiles();
  const linkOptions = useLinkOptions();
  const envelopes = useCompletedEnvelopes(orgId);
  const pofCount = useQuery({
    queryKey: ["documents", orgId, "pof-count"], enabled: !!orgId,
    queryFn: async () => {
      const { count, error } = await supabase.from("proof_of_funds").select("id", { count: "exact", head: true }).eq("organization_id", orgId!);
      if (error) throw error;
      return count ?? 0;
    },
  });
  const m = useDocumentMutations();
  const allFolders = React.useMemo(() => folders.data ?? [], [folders.data]);
  const fa = useFileActions(allFolders);

  const [creating, setCreating] = React.useState(false);
  const [renaming, setRenaming] = React.useState<FolderRow | null>(null);
  const [moving, setMoving] = React.useState<FolderRow | null>(null);
  const [deleting, setDeleting] = React.useState<FolderRow | null>(null);

  const byId = React.useMemo(() => new Map(allFolders.map((f) => [f.id, f])), [allFolders]);
  const currentFolder = current ? byId.get(current) : undefined;
  const isDbFolder = !!currentFolder;
  const path = isDbFolder ? folderPath(allFolders, current) : [];
  const inPropertyTree = path[0]?.property_id && path[0].parent_id === null;

  const childCount = (id: string) => allFolders.some((f) => f.parent_id === id);
  const toTile = (f: FolderRow): FolderTile => {
    const st = stats.data?.get(f.id);
    return {
      id: f.id, name: f.name, icon: iconForFolder(f.name, !!f.property_id && !f.parent_id), color: f.color as FolderColor, isFavorite: f.is_favorite,
      fileCount: st?.file_count ?? 0, lastModified: st?.last_modified ?? f.updated_at, hasChildren: childCount(f.id),
    };
  };
  const sortTiles = (t: FolderTile[]) => [...t].sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite) || a.name.localeCompare(b.name));

  const propertyRoots = allFolders.filter((f) => f.parent_id === null && f.property_id);
  const tiles: FolderTile[] = React.useMemo(() => {
    if (current === VIRTUAL.properties) {
      return sortTiles((linkOptions.data?.properties ?? []).map((p) => {
        const f = propertyRoots.find((r) => r.property_id === p.id);
        return f ? toTile(f) : { id: `property:${p.id}`, name: `${p.address} Transaction`, icon: MapPin, color: "green" as FolderColor, isFavorite: false, fileCount: 0, lastModified: null, hasChildren: true, virtual: true };
      }));
    }
    if (current && !isDbFolder) return [];
    const children = allFolders.filter((f) => f.parent_id === (current ?? null) && (current ? true : !f.property_id));
    const list = children.map(toTile);
    if (!current) {
      const propFiles = propertyRoots.reduce((n, f) => n + (stats.data?.get(f.id)?.file_count ?? 0), 0);
      const propLast = propertyRoots.map((f) => stats.data?.get(f.id)?.last_modified).filter(Boolean).sort().pop() ?? null;
      list.push(
        { id: VIRTUAL.properties, name: "Properties", icon: Home, color: "blue", isFavorite: false, fileCount: propFiles, lastModified: propLast, hasChildren: true, virtual: true },
        { id: VIRTUAL.pof, name: "Proof Of Funds", icon: DollarSign, color: "blue", isFavorite: false, fileCount: pofCount.data ?? 0, lastModified: null, hasChildren: false, virtual: true },
        { id: VIRTUAL.signed, name: "Signed Contracts", icon: FileSignature, color: "blue", isFavorite: false, fileCount: envelopes.data?.length ?? 0, lastModified: envelopes.data?.[0]?.completed_at ?? null, hasChildren: false, virtual: true },
      );
    }
    return sortTiles(list);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, allFolders, stats.data, linkOptions.data, pofCount.data, envelopes.data, isDbFolder]);

  const filters = { query, propertyId: filterProperty, dealSourceId: filterContact, kind: filterKind };
  const searching = hasActiveFilters(filters);
  const visibleFiles = (files.data ?? []).filter((d) => (searching ? matchesDocumentFilters(d, filters) : d.folder_id === (isDbFolder ? current : null)));
  const visibleTiles = searching ? (query ? sortTiles(allFolders.filter((f) => f.name.toLowerCase().includes(query.toLowerCase())).map(toTile)) : []) : tiles;

  const onOpenTile = async (t: FolderTile) => {
    if (t.id.startsWith("property:")) {
      try { openFolder(await m.ensurePropertyFolder.mutateAsync(t.id.slice(9))); }
      catch (e) { toast.error("Couldn't Open Property Folder", { description: friendlyDocumentError(e) }); }
      return;
    }
    if (searching) setParam({ q: null, property: null, contact: null, type: null, folder: t.id });
    else openFolder(t.id);
  };
  const folderAction = (fn: () => Promise<unknown>, ok: string) => fn().then(() => toast.success(ok), (e) => toast.error(friendlyDocumentError(e)));
  const folderActions = {
    onOpen: onOpenTile,
    onRename: (id: string) => setRenaming(byId.get(id) ?? null),
    onMove: (id: string) => setMoving(byId.get(id) ?? null),
    onDelete: (id: string) => setDeleting(byId.get(id) ?? null),
    onChangeColor: (id: string, color: FolderColor) => folderAction(() => m.updateFolder.mutateAsync({ id, patch: { color } }), "Folder Color Updated"),
    onToggleFavorite: (id: string) => {
      const f = byId.get(id);
      if (f) folderAction(() => m.updateFolder.mutateAsync({ id, patch: { is_favorite: !f.is_favorite } }), f.is_favorite ? "Removed From Favorites" : "Added To Favorites");
    },
  };

  const goBack = () => {
    if (!current) return;
    if (current === VIRTUAL.properties || current === VIRTUAL.pof || current === VIRTUAL.signed || !currentFolder) return openFolder(null);
    if (currentFolder.parent_id) return openFolder(currentFolder.parent_id);
    openFolder(currentFolder.property_id ? VIRTUAL.properties : null);
  };

  const crumbs: { id: string; name: string }[] = [
    ...(inPropertyTree || current === VIRTUAL.properties ? [{ id: VIRTUAL.properties, name: "Properties" }] : []),
    ...(current === VIRTUAL.signed ? [{ id: VIRTUAL.signed, name: "Signed Contracts" }] : []),
    ...path.map((f) => ({ id: f.id, name: f.name })),
  ];
  const deletingStat = deleting ? stats.data?.get(deleting.id) : undefined;
  const deletingNonEmpty = !!deleting && ((deletingStat?.direct_count ?? 0) > 0 || childCount(deleting.id));
  const loadError = folders.error || stats.error || files.error;
  const loading = !orgId || folders.isLoading || stats.isLoading || files.isLoading;
  const canCreateHere = !current || isDbFolder;
  const canUploadHere = !searching && (!current || isDbFolder);

  if (current === VIRTUAL.pof) {
    return (
      <PageLayout>
        <div className="flex items-center gap-3 mb-4">
          <Button variant="ghost" size="icon" onClick={goBack} className="h-9 w-9" aria-label="Back"><ArrowLeft className="h-5 w-5" /></Button>
          <div className="flex items-center gap-2">
            <button onClick={() => openFolder(null)} className="text-2xl font-bold text-muted-foreground hover:text-foreground transition-colors">Documents</button>
            <ChevronRight className="h-5 w-5 text-muted-foreground" />
            <span className="text-lg font-semibold text-foreground">Proof Of Funds</span>
          </div>
        </div>
        <POFManager onBack={goBack} />
      </PageLayout>
    );
  }

  return (
    <PageLayout>
      {!current && <PendingCustomizationBanner onOpenTemplates={openTemplates} />}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3 min-w-0">
          {current && <Button variant="ghost" size="icon" onClick={goBack} className="h-9 w-9" aria-label="Back"><ArrowLeft className="h-5 w-5" /></Button>}
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 min-w-0">
            <button onClick={() => openFolder(null)} className={cn("text-2xl font-bold transition-colors", current ? "text-muted-foreground hover:text-foreground" : "text-foreground")}>Documents</button>
            {crumbs.map((c, i) => (
              <React.Fragment key={c.id}>
                <ChevronRight className="h-5 w-5 text-muted-foreground" />
                <button onClick={() => openFolder(c.id)} aria-current={i === crumbs.length - 1 ? "page" : undefined}
                  className={cn("text-lg font-semibold transition-colors truncate max-w-[16rem]", i === crumbs.length - 1 ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>{c.name}</button>
              </React.Fragment>
            ))}
          </nav>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Search Files, Tags & Folders" aria-label="Search Documents" value={query} onChange={(e) => setParam({ q: e.target.value || null })} className="pl-10 w-64 bg-background" />
          </div>
          <Button variant={showFilters ? "secondary" : "outline"} size="icon" aria-label="Filters" aria-pressed={showFilters} onClick={() => setShowFilters((s) => !s)}><SlidersHorizontal className="h-4 w-4" /></Button>
          <div className="flex items-center bg-muted rounded-lg p-1">
            {(["grid", "list"] as const).map((v) => (
              <button key={v} aria-label={v === "grid" ? "Grid View" : "List View"} aria-pressed={viewMode === v} onClick={() => setParam({ view: v === "grid" ? null : v })}
                className={cn("p-2 rounded-md transition-colors", viewMode === v ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground")}>
                {v === "grid" ? <LayoutGrid className="h-4 w-4" /> : <List className="h-4 w-4" />}
              </button>
            ))}
          </div>
          {canCreateHere && <Button className="gap-2" onClick={() => setCreating(true)}><Plus className="h-4 w-4" />New Folder</Button>}
        </div>
      </div>

      {showFilters && (
        <div className="flex flex-wrap items-center gap-3 mb-4 rounded-xl border border-border bg-muted/20 p-3">
          <FilterSelect label="Property" value={filterProperty} onChange={(v) => setParam({ property: v })} options={(linkOptions.data?.properties ?? []).map((p) => ({ id: p.id, label: p.address }))} />
          <FilterSelect label="Contact" value={filterContact} onChange={(v) => setParam({ contact: v })} options={(linkOptions.data?.contacts ?? []).map((c) => ({ id: c.id, label: c.name }))} />
          <FilterSelect label="Type" value={filterKind} onChange={(v) => setParam({ type: v })} options={[{ id: "pdf", label: "PDF" }, { id: "image", label: "Images" }, { id: "office", label: "Office Docs" }, { id: "text", label: "Text & CSV" }]} />
          {searching && <Button variant="ghost" size="sm" onClick={() => setParam({ q: null, property: null, contact: null, type: null })}>Clear</Button>}
        </div>
      )}

      {current === VIRTUAL.signed && orgId ? (
        <SignedContractsView organizationId={orgId} query={query} />
      ) : loadError ? (
        <div className="flex flex-col items-center py-16 text-center gap-3" role="alert">
          <AlertTriangle className="h-10 w-10 text-warning" />
          <p className="font-medium">Couldn't Load Documents</p>
          <p className="text-sm text-muted-foreground">{friendlyDocumentError(loadError)}</p>
          <Button variant="outline" onClick={() => { void folders.refetch(); void stats.refetch(); void files.refetch(); }}>Try Again</Button>
        </div>
      ) : loading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-7 w-7 animate-spin text-muted-foreground" aria-label="Loading Documents" /></div>
      ) : current && current !== VIRTUAL.properties && !isDbFolder ? (
        <div className="text-center py-16 space-y-3"><p className="font-medium">Folder Not Found</p><Button variant="outline" onClick={() => openFolder(null)}>Back To Documents</Button></div>
      ) : (
        <div className="space-y-6">
          {searching && <p className="text-sm text-muted-foreground tabular-nums">{visibleFiles.length} Matching {visibleFiles.length === 1 ? "File" : "Files"} Across All Folders</p>}
          {visibleTiles.length > 0 && (viewMode === "grid" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-2">
              {visibleTiles.map((t) => <FolderCard key={t.id} folder={t} actions={folderActions} />)}
            </div>
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border bg-card">
              {visibleTiles.map((t) => (
                <li key={t.id}><button className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/40" onClick={() => onOpenTile(t)}>
                  <t.icon className="h-5 w-5 text-primary" /><span className="flex-1 text-sm font-medium truncate">{t.name}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{t.fileCount ?? 0} Files</span>
                </button></li>
              ))}
            </ul>
          ))}
          {current === VIRTUAL.properties && visibleTiles.length === 0 && (
            <EmptyState title="No Properties Yet" body="Add A Property And Its Transaction Folder Appears Here Automatically." />
          )}
          {canUploadHere && orgId && (
            <UploadZone organizationId={orgId} folderId={isDbFolder ? current : null} propertyId={currentFolder?.property_id ?? null} onUploaded={() => void m.invalidate()} compact={visibleFiles.length > 0} />
          )}
          {visibleFiles.length > 0 ? (
            <DocumentList docs={visibleFiles} actions={fa.actions} propertyLabel={fa.propertyLabel} contactLabel={fa.contactLabel}
              folderLabel={searching ? (id) => folderPathLabel(allFolders, id) : undefined} />
          ) : searching ? (
            visibleTiles.length === 0 && <EmptyState title="No Matches" body="Try A Different File Name, Tag, Or Filter." />
          ) : isDbFolder && visibleTiles.length === 0 && (
            <EmptyState title="This Folder Is Empty" body="Upload Files Above Or Create A Sub-Folder." />
          )}
        </div>
      )}

      {fa.dialogs}
      <TextPromptDialog open={creating} title="Create New Folder" description={currentFolder ? `Add A Folder Inside “${currentFolder.name}”` : "Add A Folder To Organize Your Documents."}
        label="Folder Name" submitLabel="Create Folder" onClose={() => setCreating(false)}
        onSubmit={async (name) => { await m.createFolder.mutateAsync({ name: normalizeFolderName(name), parentId: isDbFolder ? current : null, propertyId: currentFolder?.property_id ?? null }); toast.success("Folder Created"); }} />
      <TextPromptDialog open={!!renaming} title="Rename Folder" label="Folder Name" initial={renaming?.name ?? ""} submitLabel="Save" onClose={() => setRenaming(null)}
        onSubmit={async (name) => { await m.updateFolder.mutateAsync({ id: renaming!.id, patch: { name: normalizeFolderName(name) } }); toast.success("Folder Renamed"); }} />
      <PickerDialog open={!!moving} title="Move Folder" description={moving?.name} submitLabel="Move" onClose={() => setMoving(null)}
        fields={[{ key: "parent", label: "Destination", noneLabel: "Documents (Top Level)", initial: moving?.parent_id ?? null,
          options: moving ? allFolders.filter((f) => !descendantIds(allFolders, moving.id).has(f.id)).map((f) => ({ id: f.id, label: folderPathLabel(allFolders, f.id) })).sort((a, b) => a.label.localeCompare(b.label)) : [] }]}
        onSubmit={async (v) => { await m.updateFolder.mutateAsync({ id: moving!.id, patch: { parent_id: v.parent } }); toast.success("Folder Moved"); }} />
      <ConfirmDialog open={!!deleting} destructive title={deletingNonEmpty ? "Folder Isn't Empty" : "Delete Folder?"}
        confirmLabel={deletingNonEmpty ? "Move Contents & Delete" : "Delete Folder"} onClose={() => setDeleting(null)}
        description={deletingNonEmpty
          ? <>“{deleting?.name}” Has {deletingStat?.direct_count ?? 0} Files{deleting && childCount(deleting.id) ? " And Sub-Folders" : ""}. They Will Be Moved To “{folderPathLabel(allFolders, deleting?.parent_id ?? null)}” Before The Folder Is Deleted. No Files Are Removed.</>
          : <>“{deleting?.name}” Is Empty And Will Be Deleted.</>}
        onConfirm={async () => {
          const target = deleting!;
          await m.deleteFolder.mutateAsync({ id: target.id, moveContents: deletingNonEmpty });
          if (current === target.id) openFolder(target.parent_id);
          toast.success("Folder Deleted");
        }} />
    </PageLayout>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <FolderOpen className="h-12 w-12 text-muted-foreground/50 mb-4" />
      <h3 className="font-medium text-foreground mb-1">{title}</h3>
      <p className="text-sm text-muted-foreground">{body}</p>
    </div>
  );
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string | null; onChange: (v: string | null) => void; options: { id: string; label: string }[] }) {
  return (
    <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? null : v)}>
      <SelectTrigger className="w-48 bg-background" aria-label={`Filter By ${label}`}><SelectValue /></SelectTrigger>
      <SelectContent className="max-h-72">
        <SelectItem value={ALL}>All {label === "Property" ? "Properties" : label === "Contact" ? "Contacts" : "Types"}</SelectItem>
        {options.map((o) => <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
