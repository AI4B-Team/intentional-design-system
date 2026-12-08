CREATE TYPE public.document_source AS ENUM ('upload','esign','pof');

CREATE TABLE public.document_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  parent_id uuid,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  color text NOT NULL DEFAULT 'blue' CHECK (color IN ('blue','purple','green','orange','rose')),
  is_favorite boolean NOT NULL DEFAULT false,
  system_key text,
  property_id uuid REFERENCES public.properties(id) ON DELETE SET NULL,
  deal_source_id uuid REFERENCES public.deal_sources(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  CONSTRAINT document_folders_parent_fk FOREIGN KEY (parent_id, organization_id) REFERENCES public.document_folders(id, organization_id) ON DELETE RESTRICT,
  CONSTRAINT document_folders_not_self CHECK (parent_id IS NULL OR parent_id <> id)
);
CREATE UNIQUE INDEX document_folders_unique_name ON public.document_folders (organization_id, COALESCE(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(btrim(name))) WHERE NOT (parent_id IS NULL AND property_id IS NOT NULL);
CREATE UNIQUE INDEX document_folders_property_root ON public.document_folders (organization_id, property_id) WHERE parent_id IS NULL AND property_id IS NOT NULL;
CREATE UNIQUE INDEX document_folders_system_key ON public.document_folders (organization_id, system_key) WHERE system_key IS NOT NULL AND parent_id IS NULL;
CREATE INDEX document_folders_parent_idx ON public.document_folders (parent_id);
CREATE INDEX document_folders_property_idx ON public.document_folders (property_id) WHERE property_id IS NOT NULL;
CREATE INDEX document_folders_deal_source_idx ON public.document_folders (deal_source_id) WHERE deal_source_id IS NOT NULL;
CREATE INDEX document_folders_created_by_idx ON public.document_folders (created_by);

CREATE TABLE public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  folder_id uuid,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 255),
  storage_path text NOT NULL UNIQUE,
  mime_type text,
  size_bytes bigint NOT NULL DEFAULT 0 CHECK (size_bytes >= 0 AND size_bytes <= 52428800),
  sha256 text,
  property_id uuid REFERENCES public.properties(id) ON DELETE SET NULL,
  deal_source_id uuid REFERENCES public.deal_sources(id) ON DELETE SET NULL,
  transaction_id uuid REFERENCES public.property_transactions(id) ON DELETE SET NULL,
  tags text[] NOT NULL DEFAULT '{}',
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  source public.document_source NOT NULL DEFAULT 'upload',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT documents_folder_fk FOREIGN KEY (folder_id, organization_id) REFERENCES public.document_folders(id, organization_id) ON DELETE RESTRICT,
  CONSTRAINT documents_storage_path_org CHECK (split_part(storage_path, '/', 1) = organization_id::text)
);
CREATE INDEX documents_org_folder_idx ON public.documents (organization_id, folder_id);
CREATE INDEX documents_folder_idx ON public.documents (folder_id);
CREATE INDEX documents_property_idx ON public.documents (property_id) WHERE property_id IS NOT NULL;
CREATE INDEX documents_deal_source_idx ON public.documents (deal_source_id) WHERE deal_source_id IS NOT NULL;
CREATE INDEX documents_transaction_idx ON public.documents (transaction_id) WHERE transaction_id IS NOT NULL;
CREATE INDEX documents_uploaded_by_idx ON public.documents (uploaded_by);
CREATE INDEX documents_tags_idx ON public.documents USING gin (tags);
CREATE INDEX documents_org_updated_idx ON public.documents (organization_id, updated_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_folders, public.documents TO authenticated;
GRANT ALL ON public.document_folders, public.documents TO service_role;
ALTER TABLE public.document_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members read folders" ON public.document_folders FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "Members create folders" ON public.document_folders FOR INSERT TO authenticated WITH CHECK (public.is_org_member(organization_id) AND created_by = auth.uid());
CREATE POLICY "Members update folders" ON public.document_folders FOR UPDATE TO authenticated USING (public.is_org_member(organization_id)) WITH CHECK (public.is_org_member(organization_id));
CREATE POLICY "Members delete folders" ON public.document_folders FOR DELETE TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "Members read documents" ON public.documents FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "Members create documents" ON public.documents FOR INSERT TO authenticated WITH CHECK (public.is_org_member(organization_id) AND uploaded_by = auth.uid());
CREATE POLICY "Members update documents" ON public.documents FOR UPDATE TO authenticated USING (public.is_org_member(organization_id)) WITH CHECK (public.is_org_member(organization_id));
CREATE POLICY "Members delete documents" ON public.documents FOR DELETE TO authenticated USING (public.is_org_member(organization_id));

-- Linked records must belong to the same workspace; storage path is immutable.
CREATE OR REPLACE FUNCTION public.documents_validate_links()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.property_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM properties WHERE id = NEW.property_id AND organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'property_not_in_workspace' USING ERRCODE = '23514';
  END IF;
  IF NEW.deal_source_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM deal_sources WHERE id = NEW.deal_source_id AND organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'contact_not_in_workspace' USING ERRCODE = '23514';
  END IF;
  IF TG_TABLE_NAME = 'documents' THEN
    IF NEW.transaction_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM property_transactions WHERE id = NEW.transaction_id AND organization_id = NEW.organization_id) THEN
      RAISE EXCEPTION 'transaction_not_in_workspace' USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'UPDATE' AND (NEW.storage_path IS DISTINCT FROM OLD.storage_path OR NEW.organization_id IS DISTINCT FROM OLD.organization_id) THEN
      RAISE EXCEPTION 'document_storage_immutable' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_OP = 'UPDATE' AND NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
    RAISE EXCEPTION 'folder_workspace_immutable' USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.documents_validate_links() FROM public, anon, authenticated;
CREATE TRIGGER document_folders_validate BEFORE INSERT OR UPDATE ON public.document_folders FOR EACH ROW EXECUTE FUNCTION public.documents_validate_links();
CREATE TRIGGER documents_validate BEFORE INSERT OR UPDATE ON public.documents FOR EACH ROW EXECUTE FUNCTION public.documents_validate_links();

-- Prevent folder cycles when moving folders.
CREATE OR REPLACE FUNCTION public.document_folders_prevent_cycle()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.parent_id IS NOT NULL AND EXISTS (
    WITH RECURSIVE up AS (
      SELECT id, parent_id FROM document_folders WHERE id = NEW.parent_id
      UNION ALL SELECT f.id, f.parent_id FROM document_folders f JOIN up ON f.id = up.parent_id
    ) SELECT 1 FROM up WHERE id = NEW.id
  ) THEN RAISE EXCEPTION 'folder_cycle' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER document_folders_cycle BEFORE UPDATE OF parent_id ON public.document_folders FOR EACH ROW EXECUTE FUNCTION public.document_folders_prevent_cycle();

-- Recursive file count and last-modified per folder (runs with caller's permissions).
CREATE OR REPLACE FUNCTION public.document_folder_stats(p_org uuid)
RETURNS TABLE (folder_id uuid, file_count bigint, direct_count bigint, last_modified timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH RECURSIVE tree AS (
    SELECT id AS root_id, id FROM document_folders WHERE organization_id = p_org
    UNION ALL
    SELECT t.root_id, f.id FROM tree t JOIN document_folders f ON f.parent_id = t.id
  )
  SELECT t.root_id,
         count(d.id),
         count(d.id) FILTER (WHERE d.folder_id = t.root_id),
         greatest(max(d.updated_at), max(f.updated_at))
  FROM tree t
  JOIN document_folders f ON f.id = t.id
  LEFT JOIN documents d ON d.folder_id = t.id
  GROUP BY t.root_id
$$;
REVOKE EXECUTE ON FUNCTION public.document_folder_stats(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.document_folder_stats(uuid) TO authenticated, service_role;

-- Delete a folder: refuse when not empty unless contents are moved to the parent first.
CREATE OR REPLACE FUNCTION public.document_delete_folder(p_folder uuid, p_move_contents boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_folder document_folders%ROWTYPE;
BEGIN
  SELECT * INTO v_folder FROM document_folders WHERE id = p_folder FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'folder_not_found' USING ERRCODE = 'P0002'; END IF;
  IF EXISTS (SELECT 1 FROM documents WHERE folder_id = p_folder) OR EXISTS (SELECT 1 FROM document_folders WHERE parent_id = p_folder) THEN
    IF NOT p_move_contents THEN RAISE EXCEPTION 'folder_not_empty' USING ERRCODE = '23514'; END IF;
    UPDATE documents SET folder_id = v_folder.parent_id WHERE folder_id = p_folder;
    UPDATE document_folders SET parent_id = v_folder.parent_id WHERE parent_id = p_folder;
    IF FOUND AND EXISTS (SELECT 1 FROM documents WHERE folder_id = p_folder) THEN RAISE EXCEPTION 'folder_move_failed'; END IF;
  END IF;
  DELETE FROM document_folders WHERE id = p_folder;
  IF NOT FOUND THEN RAISE EXCEPTION 'folder_delete_denied' USING ERRCODE = '42501'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.document_delete_folder(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.document_delete_folder(uuid, boolean) TO authenticated, service_role;

-- Default workspace folders and lazily created property folders.
CREATE OR REPLACE FUNCTION public.document_ensure_defaults(p_org uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE r record; v_parent uuid; s text;
BEGIN
  IF NOT public.is_org_member(p_org) THEN RAISE EXCEPTION 'not_a_member' USING ERRCODE = '42501'; END IF;
  FOR r IN SELECT * FROM (VALUES
    ('templates','Templates', ARRAY['Contract Templates','Disclosure Templates','Addendum Templates','Letter Templates']),
    ('company-docs','Company Documents', ARRAY['Entity Documents','Licenses & Permits','Bank Statements']),
    ('legal','Legal & Compliance', ARRAY[]::text[]),
    ('marketing','Marketing Materials', ARRAY[]::text[]),
    ('insurance','Insurance', ARRAY[]::text[]),
    ('tax','Tax Documents', ARRAY[]::text[]),
    ('vendors','Contractors & Vendors', ARRAY[]::text[])
  ) AS v(k, n, subs) LOOP
    IF NOT EXISTS (SELECT 1 FROM document_folders WHERE organization_id = p_org AND system_key = r.k AND parent_id IS NULL) THEN
      BEGIN
        INSERT INTO document_folders (organization_id, name, system_key, created_by) VALUES (p_org, r.n, r.k, auth.uid()) RETURNING id INTO v_parent;
        FOREACH s IN ARRAY r.subs LOOP
          INSERT INTO document_folders (organization_id, parent_id, name, created_by) VALUES (p_org, v_parent, s, auth.uid());
        END LOOP;
      EXCEPTION WHEN unique_violation THEN NULL;
      END;
    END IF;
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.document_ensure_defaults(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.document_ensure_defaults(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.document_ensure_property_folder(p_property uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_prop record; v_id uuid; s text; v_colors text[] := ARRAY['green','purple','orange','rose','blue'];
BEGIN
  SELECT id, organization_id, address INTO v_prop FROM properties WHERE id = p_property;
  IF NOT FOUND OR v_prop.organization_id IS NULL OR NOT public.is_org_member(v_prop.organization_id) THEN
    RAISE EXCEPTION 'property_not_found' USING ERRCODE = 'P0002';
  END IF;
  SELECT id INTO v_id FROM document_folders WHERE organization_id = v_prop.organization_id AND property_id = p_property AND parent_id IS NULL;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  BEGIN
    INSERT INTO document_folders (organization_id, name, color, property_id, created_by)
    VALUES (v_prop.organization_id, left(COALESCE(NULLIF(btrim(v_prop.address), ''), 'Property') || ' Transaction', 120),
            v_colors[1 + abs(hashtext(p_property::text)) % 5], p_property, auth.uid())
    RETURNING id INTO v_id;
    FOREACH s IN ARRAY ARRAY['Property Photos','Contracts','Disclosures','Title & Escrow','Inspections','Financing & POF','Closing Documents','Repairs & Rehab','Comps & Analysis','Addendums'] LOOP
      INSERT INTO document_folders (organization_id, parent_id, name, property_id, created_by) VALUES (v_prop.organization_id, v_id, s, p_property, auth.uid());
    END LOOP;
  EXCEPTION WHEN unique_violation THEN
    SELECT id INTO v_id FROM document_folders WHERE organization_id = v_prop.organization_id AND property_id = p_property AND parent_id IS NULL;
  END;
  RETURN v_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.document_ensure_property_folder(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.document_ensure_property_folder(uuid) TO authenticated, service_role;

-- Storage: private org-documents bucket, objects under <org_id>/...
CREATE POLICY "Members read org documents" ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'org-documents' AND EXISTS (SELECT 1 FROM public.organization_members om WHERE om.user_id = auth.uid() AND om.status = 'active' AND om.organization_id::text = (storage.foldername(name))[1]));
CREATE POLICY "Members upload org documents" ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'org-documents' AND EXISTS (SELECT 1 FROM public.organization_members om WHERE om.user_id = auth.uid() AND om.status = 'active' AND om.organization_id::text = (storage.foldername(name))[1]));
CREATE POLICY "Members delete org documents" ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'org-documents' AND EXISTS (SELECT 1 FROM public.organization_members om WHERE om.user_id = auth.uid() AND om.status = 'active' AND om.organization_id::text = (storage.foldername(name))[1]));
CREATE POLICY org_documents_read_guard ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated USING (
  bucket_id <> 'org-documents' OR EXISTS (SELECT 1 FROM public.organization_members om WHERE om.user_id = auth.uid() AND om.status = 'active' AND om.organization_id::text = (storage.foldername(name))[1]));
CREATE POLICY org_documents_insert_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (
  bucket_id <> 'org-documents' OR EXISTS (SELECT 1 FROM public.organization_members om WHERE om.user_id = auth.uid() AND om.status = 'active' AND om.organization_id::text = (storage.foldername(name))[1]));
CREATE POLICY org_documents_update_guard ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING (bucket_id <> 'org-documents') WITH CHECK (bucket_id <> 'org-documents');
CREATE POLICY org_documents_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING (
  bucket_id <> 'org-documents' OR EXISTS (SELECT 1 FROM public.organization_members om WHERE om.user_id = auth.uid() AND om.status = 'active' AND om.organization_id::text = (storage.foldername(name))[1]));
CREATE POLICY org_documents_no_anon ON storage.objects AS RESTRICTIVE FOR ALL TO anon USING (bucket_id <> 'org-documents') WITH CHECK (bucket_id <> 'org-documents');