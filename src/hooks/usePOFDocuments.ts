import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useOrganization } from '@/contexts/OrganizationContext';

export interface POFDocument {
  id: string;
  user_id: string;
  organization_id: string | null;
  file_name: string;
  file_url: string;
  file_size: number | null;
  expiration_date: string;
  amount: number;
  lender_name: string | null;
  lender_contact: string | null;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export function usePOFDocuments() {
  const { user } = useAuth();
  const { organization } = useOrganization();

  return useQuery({
    queryKey: ['pof-documents', organization?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('proof_of_funds')
        .select('*')
        .eq('organization_id', organization!.id)
        .eq('is_active', true)
        .order('expiration_date', { ascending: true });

      if (error) throw error;
      return data as POFDocument[];
    },
    enabled: !!user && !!organization,
  });
}

export function useActivePOFDocuments() {
  const { user } = useAuth();
  const { organization } = useOrganization();

  return useQuery({
    queryKey: ['pof-documents-active', organization?.id],
    queryFn: async () => {
      const today = new Date().toISOString().split('T')[0];
      
      const { data, error } = await supabase
        .from('proof_of_funds')
        .select('*')
        .eq('organization_id', organization!.id)
        .eq('is_active', true)
        .gte('expiration_date', today)
        .order('amount', { ascending: false });

      if (error) throw error;
      return data as POFDocument[];
    },
    enabled: !!user && !!organization,
  });
}

// ---- Uploads to private storage (org-documents bucket, <org_id>/<uuid>/<name>) ----

const POF_BUCKET = 'org-documents';

/** Storage path for an uploaded POF; legacy rows may hold a full URL instead. */
export const isStoragePath = (fileUrl: string) => !/^https?:\/\//.test(fileUrl) && !fileUrl.startsWith('blob:');

/** Short-lived signed link to a POF file (5 minutes); files are never public. */
export async function getPOFSignedUrl(fileUrl: string): Promise<string | null> {
  if (!isStoragePath(fileUrl)) return fileUrl;
  const { data, error } = await supabase.storage.from(POF_BUCKET).createSignedUrl(fileUrl, 300);
  if (error) return null;
  return data.signedUrl;
}

export function usePOFMutations() {
  const { user } = useAuth();
  const { organization } = useOrganization();
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['pof-documents'] });
    qc.invalidateQueries({ queryKey: ['pof-documents-active'] });
    qc.invalidateQueries({ queryKey: ['documents'] });
  };

  const upload = useMutation({
    mutationFn: async (input: { file: File; amount: number; lenderName?: string; expirationDate: string; notes?: string }) => {
      if (!user || !organization) throw new Error('Sign in to a workspace first');
      const safe = input.file.name.replace(/[^\w.\- ]+/g, '_');
      const path = `${organization.id}/${crypto.randomUUID()}/${safe}`;
      const { error: upErr } = await supabase.storage.from(POF_BUCKET).upload(path, input.file, { contentType: input.file.type || undefined });
      if (upErr) throw upErr;
      const { data, error } = await supabase
        .from('proof_of_funds')
        .insert({
          user_id: user.id,
          organization_id: organization.id,
          file_name: input.file.name,
          file_url: path,
          file_size: input.file.size,
          amount: input.amount,
          lender_name: input.lenderName || null,
          expiration_date: input.expirationDate,
          notes: input.notes || null,
          is_active: true,
        })
        .select('*')
        .single();
      if (error) {
        await supabase.storage.from(POF_BUCKET).remove([path]);
        throw error;
      }
      return data as POFDocument;
    },
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: async (doc: Pick<POFDocument, 'id' | 'file_url'>) => {
      // Storage object first, then the row, so no row points at a missing file
      if (isStoragePath(doc.file_url)) {
        const { error: sErr } = await supabase.storage.from(POF_BUCKET).remove([doc.file_url]);
        if (sErr) throw sErr;
      }
      const { error } = await supabase.from('proof_of_funds').delete().eq('id', doc.id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  return { upload, remove };
}

/** Map a DB row to the Offer Blaster / wizard shape. */
export function toOfferPOF(d: POFDocument) {
  return {
    id: d.id,
    userId: d.user_id,
    fileName: d.file_name,
    fileUrl: d.file_url,
    expirationDate: d.expiration_date,
    amount: Number(d.amount),
    lenderName: d.lender_name || '',
    isActive: d.is_active,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  };
}
