import { Link } from "react-router-dom";
import { FolderOpen, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useDocumentFolders, useDocumentMutations, useLinkedDocuments } from "@/hooks/useDocuments";
import { DocumentList } from "./DocumentList";
import { UploadZone } from "./UploadZone";
import { folderPathLabel, useFileActions } from "./FileActions";

/** Files linked to one property or contact, shown on their detail pages. */
export function LinkedDocumentsList({ propertyId, dealSourceId }: { propertyId?: string; dealSourceId?: string }) {
  const { organization } = useOrganization();
  const { data, isLoading, error, refetch } = useLinkedDocuments({ propertyId, dealSourceId });
  const folders = useDocumentFolders();
  const fa = useFileActions(folders.data ?? []);
  const m = useDocumentMutations();
  const rootFolder = propertyId ? folders.data?.find((f) => f.property_id === propertyId && f.parent_id === null) : undefined;
  const href = rootFolder ? `/documents?folder=${rootFolder.id}` : propertyId ? `/documents?property=${propertyId}` : `/documents?contact=${dealSourceId}`;

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold text-foreground">Documents</h3>
        <Button asChild variant="outline" size="sm"><Link to={href}><FolderOpen className="h-4 w-4" />Open In Documents</Link></Button>
      </div>
      {organization && (
        <UploadZone compact organizationId={organization.id} folderId={rootFolder?.id ?? null} propertyId={propertyId ?? null} dealSourceId={dealSourceId ?? null}
          onUploaded={() => { void m.invalidate(); void refetch(); }} />
      )}
      {isLoading ? <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading Documents" /></div>
        : error ? <div className="text-center py-6 space-y-2" role="alert"><p className="text-sm text-destructive">Couldn't Load Documents</p><Button size="sm" variant="outline" onClick={() => refetch()}>Try Again</Button></div>
        : !data?.length ? <p className="text-sm text-muted-foreground text-center py-6">No Documents Linked Yet.</p>
        : <DocumentList docs={data} actions={fa.actions} propertyLabel={fa.propertyLabel} contactLabel={fa.contactLabel} folderLabel={(id) => folderPathLabel(folders.data ?? [], id)} />}
      {fa.dialogs}
    </div>
  );
}
