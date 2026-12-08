import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useOrganization } from "@/contexts/OrganizationContext";
import { DOCUMENTS_BUCKET, SIGNED_URL_SECONDS, buildStoragePath, validateUploadFile, type FolderColor } from "@/lib/documents";
import type { Tables } from "@/integrations/supabase/types";

export type FolderRow = Tables<"document_folders">;
export type DocumentRow = Tables<"documents">;
export interface FolderStat { folder_id: string; file_count: number; direct_count: number; last_modified: string | null }

const keys = {
  folders: (org?: string) => ["documents", org, "folders"] as const,
  stats: (org?: string) => ["documents", org, "stats"] as const,
  docs: (org?: string) => ["documents", org, "files"] as const,
};

function useOrgId() {
  const { organization } = useOrganization();
  return organization?.id;
}

export function useDocumentFolders() {
  const org = useOrgId();
  return useQuery({
    queryKey: keys.folders(org),
    enabled: !!org,
    staleTime: 30_000,
    queryFn: async () => {
      const { error: ensureError } = await supabase.rpc("document_ensure_defaults", { p_org: org! });
      if (ensureError) throw ensureError;
      const { data, error } = await supabase.from("document_folders").select("*").eq("organization_id", org!).order("name");
      if (error) throw error;
      return data as FolderRow[];
    },
  });
}

export function useFolderStats() {
  const org = useOrgId();
  return useQuery({
    queryKey: keys.stats(org),
    enabled: !!org,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("document_folder_stats", { p_org: org! });
      if (error) throw error;
      return new Map((data ?? []).map((s) => [s.folder_id, { ...s, file_count: Number(s.file_count), direct_count: Number(s.direct_count) } as FolderStat]));
    },
  });
}

/** All workspace files; filtering happens client-side so search spans every folder. */
export function useDocumentFiles() {
  const org = useOrgId();
  return useQuery({
    queryKey: keys.docs(org),
    enabled: !!org,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("documents").select("*").eq("organization_id", org!).order("updated_at", { ascending: false }).limit(5000);
      if (error) throw error;
      return data as DocumentRow[];
    },
  });
}

export function useLinkedDocuments(link: { propertyId?: string; dealSourceId?: string }) {
  const org = useOrgId();
  return useQuery({
    queryKey: ["documents", org, "linked", link.propertyId ?? null, link.dealSourceId ?? null],
    enabled: !!org && !!(link.propertyId || link.dealSourceId),
    queryFn: async () => {
      let q = supabase.from("documents").select("*").eq("organization_id", org!).order("updated_at", { ascending: false }).limit(200);
      if (link.propertyId) q = q.eq("property_id", link.propertyId);
      if (link.dealSourceId) q = q.eq("deal_source_id", link.dealSourceId);
      const { data, error } = await q;
      if (error) throw error;
      return data as DocumentRow[];
    },
  });
}

export function useLinkOptions() {
  const org = useOrgId();
  return useQuery({
    queryKey: ["documents", org, "link-options"],
    enabled: !!org,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [p, c] = await Promise.all([
        supabase.from("properties").select("id,address,city").eq("organization_id", org!).order("address").limit(1000),
        supabase.from("deal_sources").select("id,name").eq("organization_id", org!).order("name").limit(1000),
      ]);
      if (p.error) throw p.error;
      if (c.error) throw c.error;
      return { properties: p.data ?? [], contacts: c.data ?? [] };
    },
  });
}

export function useDocumentMutations() {
  const org = useOrgId();
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ["documents", org] });
  const useM = <A,>(fn: (a: A) => Promise<unknown>) => useMutation({ mutationFn: fn, onSuccess: invalidate });

  return {
    createFolder: useM(async (a: { name: string; parentId: string | null; color?: FolderColor; propertyId?: string | null }) => {
      const { data: user } = await supabase.auth.getUser();
      const { error } = await supabase.from("document_folders").insert({ organization_id: org!, name: a.name, parent_id: a.parentId, color: a.color ?? "blue", property_id: a.propertyId ?? null, created_by: user.user?.id });
      if (error) throw error;
    }),
    updateFolder: useM(async (a: { id: string; patch: Partial<Pick<FolderRow, "name" | "color" | "is_favorite" | "parent_id">> }) => {
      const { error } = await supabase.from("document_folders").update(a.patch).eq("id", a.id);
      if (error) throw error;
    }),
    deleteFolder: useM(async (a: { id: string; moveContents: boolean }) => {
      const { error } = await supabase.rpc("document_delete_folder", { p_folder: a.id, p_move_contents: a.moveContents });
      if (error) throw error;
    }),
    ensurePropertyFolder: useMutation({
      mutationFn: async (propertyId: string) => {
        const { data, error } = await supabase.rpc("document_ensure_property_folder", { p_property: propertyId });
        if (error) throw error;
        await qc.invalidateQueries({ queryKey: keys.folders(org) });
        await qc.refetchQueries({ queryKey: keys.folders(org) });
        return data as string;
      },
    }),
    updateDocument: useM(async (a: { id: string; patch: Partial<Pick<DocumentRow, "name" | "folder_id" | "property_id" | "deal_source_id" | "tags">> }) => {
      const { error } = await supabase.from("documents").update(a.patch).eq("id", a.id);
      if (error) throw error;
    }),
    deleteDocument: useM(async (doc: DocumentRow) => {
      // Remove the file first so no row ever points at a missing object.
      const { data: removed, error: sErr } = await supabase.storage.from(DOCUMENTS_BUCKET).remove([doc.storage_path]);
      if (sErr) throw sErr;
      if (!removed?.length) {
        const { data: still } = await supabase.storage.from(DOCUMENTS_BUCKET).list(doc.storage_path.split("/").slice(0, 2).join("/"));
        if (still?.length) throw new Error("File Could Not Be Removed From Storage");
      }
      const { error } = await supabase.from("documents").delete().eq("id", doc.id);
      if (error) throw error;
    }),
    invalidate,
  };
}

export async function uploadDocument(opts: {
  organizationId: string;
  file: File;
  folderId: string | null;
  propertyId?: string | null;
  dealSourceId?: string | null;
  onProgress?: (pct: number) => void;
}): Promise<DocumentRow> {
  const check = validateUploadFile(opts.file);
  if (check.ok === false) throw new Error(check.reason);
  const id = crypto.randomUUID();
  const path = buildStoragePath(opts.organizationId, opts.file.name, id);
  const { data: session } = await supabase.auth.getSession();
  const token = session.session?.access_token;
  if (!token) throw new Error("Please Sign In Again");

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const encoded = path.split("/").map(encodeURIComponent).join("/");
    xhr.open("POST", `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/${DOCUMENTS_BUCKET}/${encoded}`);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("apikey", import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
    xhr.setRequestHeader("Content-Type", check.mime);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => e.lengthComputable && opts.onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let msg = `Upload Failed (${xhr.status})`;
      try { const b = JSON.parse(xhr.responseText); msg = b.message || b.error || msg; } catch { /* keep status message */ }
      reject(new Error(msg));
    };
    xhr.onerror = () => reject(new Error("Network Error During Upload"));
    xhr.send(opts.file);
  });

  const { data: user } = await supabase.auth.getUser();
  const { data, error } = await supabase.from("documents").insert({
    organization_id: opts.organizationId, folder_id: opts.folderId, name: opts.file.name.slice(0, 255), storage_path: path,
    mime_type: check.mime, size_bytes: opts.file.size, property_id: opts.propertyId ?? null, deal_source_id: opts.dealSourceId ?? null,
    uploaded_by: user.user?.id, source: "upload",
  }).select("*").single();
  if (error) {
    await supabase.storage.from(DOCUMENTS_BUCKET).remove([path]); // don't leave an orphaned object
    throw error;
  }
  return data as DocumentRow;
}

export async function signedDocumentUrl(doc: Pick<DocumentRow, "storage_path" | "name">, download = false): Promise<string> {
  const { data, error } = await supabase.storage.from(DOCUMENTS_BUCKET).createSignedUrl(doc.storage_path, SIGNED_URL_SECONDS, download ? { download: doc.name } : undefined);
  if (error || !data?.signedUrl) throw error ?? new Error("Could Not Create Link");
  return data.signedUrl;
}
