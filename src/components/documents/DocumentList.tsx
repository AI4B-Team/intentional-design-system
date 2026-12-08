import { Download, Edit, Eye, File, FileText, FolderInput, Image, Link2, MapPin, MoreHorizontal, Trash2, User } from "lucide-react";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { documentKind, formatBytes } from "@/lib/documents";
import type { DocumentRow } from "@/hooks/useDocuments";

export interface DocumentActions {
  onPreview: (d: DocumentRow) => void;
  onDownload: (d: DocumentRow) => void;
  onRename?: (d: DocumentRow) => void;
  onMove?: (d: DocumentRow) => void;
  onLink?: (d: DocumentRow) => void;
  onDelete?: (d: DocumentRow) => void;
}

const KindIcon = ({ mime }: { mime: string | null }) => {
  const k = documentKind(mime);
  const I = k === "image" ? Image : k === "pdf" || k === "text" ? FileText : File;
  return <I className="h-5 w-5 text-primary flex-shrink-0" />;
};

export function DocumentList({ docs, actions, propertyLabel, contactLabel, folderLabel }: {
  docs: DocumentRow[];
  actions: DocumentActions;
  propertyLabel?: (id: string) => string | undefined;
  contactLabel?: (id: string) => string | undefined;
  folderLabel?: (id: string | null) => string | undefined;
}) {
  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-card" aria-label="Files">
      {docs.map((d) => {
        const prop = d.property_id ? propertyLabel?.(d.property_id) : undefined;
        const contact = d.deal_source_id ? contactLabel?.(d.deal_source_id) : undefined;
        const folder = folderLabel?.(d.folder_id);
        return (
          <li key={d.id} className="flex items-center gap-3 px-4 py-3 min-w-0" data-testid="document-row">
            <KindIcon mime={d.mime_type} />
            <button className="min-w-0 flex-1 text-left" onClick={() => actions.onPreview(d)}>
              <p className="text-sm font-medium text-foreground truncate">{d.name}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                <span>{formatBytes(d.size_bytes)}</span>
                <span>{format(new Date(d.updated_at), "MMM dd, yyyy")}</span>
                {folder && <span className="truncate">In {folder}</span>}
                {prop && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{prop}</span>}
                {contact && <span className="inline-flex items-center gap-1"><User className="h-3 w-3" />{contact}</span>}
                {d.tags.map((t) => <Badge key={t} variant="secondary" className="h-5 px-1.5 text-[10px]">{t}</Badge>)}
              </div>
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button aria-label={`File Actions For ${d.name}`} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><MoreHorizontal className="h-4 w-4" /></button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem className="gap-2" onClick={() => actions.onPreview(d)}><Eye className="h-4 w-4" />Preview</DropdownMenuItem>
                <DropdownMenuItem className="gap-2" onClick={() => actions.onDownload(d)}><Download className="h-4 w-4" />Download</DropdownMenuItem>
                {actions.onRename && <DropdownMenuItem className="gap-2" onClick={() => actions.onRename!(d)}><Edit className="h-4 w-4" />Rename</DropdownMenuItem>}
                {actions.onMove && <DropdownMenuItem className="gap-2" onClick={() => actions.onMove!(d)}><FolderInput className="h-4 w-4" />Move To</DropdownMenuItem>}
                {actions.onLink && <DropdownMenuItem className="gap-2" onClick={() => actions.onLink!(d)}><Link2 className="h-4 w-4" />Links & Tags</DropdownMenuItem>}
                {actions.onDelete && <><DropdownMenuSeparator /><DropdownMenuItem className="gap-2 text-destructive focus:text-destructive" onClick={() => actions.onDelete!(d)}><Trash2 className="h-4 w-4" />Delete</DropdownMenuItem></>}
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        );
      })}
    </ul>
  );
}
