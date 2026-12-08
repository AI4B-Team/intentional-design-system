import * as React from "react";
import { toast } from "sonner";
import { friendlyDocumentError, folderPath, parseTags } from "@/lib/documents";
import { signedDocumentUrl, useDocumentMutations, useLinkOptions, type DocumentRow, type FolderRow } from "@/hooks/useDocuments";
import { ConfirmDialog, PickerDialog, PreviewDialog, TextPromptDialog, triggerDownload } from "./DocumentDialogs";
import type { DocumentActions } from "./DocumentList";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function folderPathLabel(folders: FolderRow[], id: string | null) {
  return id ? folderPath(folders, id).map((f) => f.name).join(" / ") : "Documents";
}

/** Shared preview / download / rename / move / link / delete flows for any list of files. */
export function useFileActions(folders: FolderRow[]) {
  const m = useDocumentMutations();
  const options = useLinkOptions();
  const [preview, setPreview] = React.useState<DocumentRow | null>(null);
  const [rename, setRename] = React.useState<DocumentRow | null>(null);
  const [move, setMove] = React.useState<DocumentRow | null>(null);
  const [link, setLink] = React.useState<DocumentRow | null>(null);
  const [del, setDel] = React.useState<DocumentRow | null>(null);
  const [tagText, setTagText] = React.useState("");

  const propertyLabel = React.useCallback((id: string) => options.data?.properties.find((p) => p.id === id)?.address ?? undefined, [options.data]);
  const contactLabel = React.useCallback((id: string) => options.data?.contacts.find((c) => c.id === id)?.name ?? undefined, [options.data]);

  const actions: DocumentActions = {
    onPreview: setPreview,
    onDownload: async (d) => {
      try { triggerDownload(await signedDocumentUrl(d, true)); } catch (e) { toast.error("Download Failed", { description: friendlyDocumentError(e) }); }
    },
    onRename: setRename,
    onMove: setMove,
    onLink: (d) => { setTagText(d.tags.join(", ")); setLink(d); },
    onDelete: setDel,
  };

  const folderOptions = folders.map((f) => ({ id: f.id, label: folderPathLabel(folders, f.id) })).sort((a, b) => a.label.localeCompare(b.label));

  const dialogs = (
    <>
      <PreviewDialog doc={preview} onClose={() => setPreview(null)} />
      <TextPromptDialog open={!!rename} title="Rename File" label="File Name" initial={rename?.name ?? ""} submitLabel="Save" onClose={() => setRename(null)}
        onSubmit={async (name) => { await m.updateDocument.mutateAsync({ id: rename!.id, patch: { name } }); toast.success("File Renamed"); }} />
      <PickerDialog open={!!move} title="Move File" description={move?.name} submitLabel="Move" onClose={() => setMove(null)}
        fields={[{ key: "folder", label: "Destination Folder", options: folderOptions, initial: move?.folder_id ?? null, noneLabel: "Documents (Top Level)" }]}
        onSubmit={async (v) => { await m.updateDocument.mutateAsync({ id: move!.id, patch: { folder_id: v.folder } }); toast.success("File Moved"); }} />
      <PickerDialog open={!!link} title="Links & Tags" description={link?.name} submitLabel="Save" onClose={() => setLink(null)}
        fields={[
          { key: "property", label: "Linked Property", options: (options.data?.properties ?? []).map((p) => ({ id: p.id, label: [p.address, p.city].filter(Boolean).join(", ") })), initial: link?.property_id ?? null },
          { key: "contact", label: "Linked Contact", options: (options.data?.contacts ?? []).map((c) => ({ id: c.id, label: c.name })), initial: link?.deal_source_id ?? null },
        ]}
        extra={
          <div className="space-y-2">
            <Label htmlFor="doc-tags">Tags (Comma Separated)</Label>
            <Input id="doc-tags" value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="contract, signed" />
          </div>
        }
        onSubmit={async (v) => { await m.updateDocument.mutateAsync({ id: link!.id, patch: { property_id: v.property, deal_source_id: v.contact, tags: parseTags(tagText) } }); toast.success("Links Saved"); }} />
      <ConfirmDialog open={!!del} title="Delete File?" destructive confirmLabel="Delete File" onClose={() => setDel(null)}
        description={<>“{del?.name}” Will Be Permanently Removed. This Can't Be Undone.</>}
        onConfirm={async () => { try { await m.deleteDocument.mutateAsync(del!); } catch (e) { toast.error("Delete Failed", { description: friendlyDocumentError(e) }); throw e; } toast.success("File Deleted"); }} />
    </>
  );

  return { actions, dialogs, propertyLabel, contactLabel };
}
