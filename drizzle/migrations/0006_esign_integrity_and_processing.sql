REVOKE INSERT,UPDATE,DELETE ON public.esign_events FROM authenticated,anon;
DROP POLICY IF EXISTS "Active members can append esign events" ON public.esign_events;
ALTER TABLE public.esign_envelopes ADD COLUMN IF NOT EXISTS expiry_notified_at timestamptz;
CREATE OR REPLACE FUNCTION public.esign_editable_draft(p_envelope uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.esign_envelopes e WHERE e.id=p_envelope AND e.status='draft' AND public.is_org_member(e.organization_id)); $$;
REVOKE ALL ON FUNCTION public.esign_editable_draft(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.esign_editable_draft(uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.guard_esign_browser_write() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE e record; r record; protected text[];
BEGIN
 IF current_user NOT IN ('authenticated','anon') THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF current_user='anon' THEN RAISE EXCEPTION 'esign_write_forbidden' USING ERRCODE='42501'; END IF;
 IF TG_TABLE_NAME='esign_envelopes' THEN
  IF TG_OP='DELETE' THEN IF OLD.status<>'draft' THEN RAISE EXCEPTION 'only_drafts_are_editable' USING ERRCODE='42501'; END IF; RETURN OLD; END IF;
  IF NEW.status<>'draft' OR (TG_OP='UPDATE' AND OLD.status<>'draft') THEN RAISE EXCEPTION 'only_drafts_are_editable' USING ERRCODE='42501'; END IF;
  protected:=ARRAY['status','completed_pdf_path','certificate_pdf_path','sent_at','completed_at','voided_at','void_reason','expiry_notified_at'];
 ELSE
  SELECT * INTO e FROM public.esign_envelopes WHERE id=COALESCE(NEW.envelope_id,OLD.envelope_id) FOR UPDATE;
  IF NOT FOUND OR e.status<>'draft' THEN RAISE EXCEPTION 'only_drafts_are_editable' USING ERRCODE='42501'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF TG_TABLE_NAME='esign_recipients' THEN protected:=ARRAY['access_token_hash','token_expires_at','status','sent_at','viewed_at','view_count','last_viewed_at','signed_at','signer_ip','signer_user_agent','consent_at','signature_image_path','declined_at','decline_reason'];
  ELSE SELECT * INTO r FROM public.esign_recipients WHERE id=NEW.recipient_id;
   IF r.envelope_id IS DISTINCT FROM NEW.envelope_id THEN RAISE EXCEPTION 'field_recipient_mismatch' USING ERRCODE='42501'; END IF;
   IF NOT (r.is_sender AND e.created_by=auth.uid()) THEN protected:=ARRAY['value','filled_at']; ELSE protected:=ARRAY[]::text[]; END IF;
  END IF;
 END IF;
 IF TG_OP='INSERT' THEN
  IF TG_TABLE_NAME='esign_recipients' AND (NEW.status<>'pending' OR NEW.view_count<>0) THEN RAISE EXCEPTION 'protected_signing_metadata' USING ERRCODE='42501'; END IF;
  IF EXISTS(SELECT 1 FROM unnest(protected) k WHERE k NOT IN ('status','view_count') AND (to_jsonb(NEW)->k) IS DISTINCT FROM 'null'::jsonb) THEN RAISE EXCEPTION 'protected_signing_metadata' USING ERRCODE='42501'; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM unnest(protected || ARRAY['id','organization_id','envelope_id','created_by']) k WHERE (to_jsonb(NEW)->k) IS DISTINCT FROM (to_jsonb(OLD)->k)) THEN RAISE EXCEPTION 'protected_signing_metadata' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER esign_envelopes_browser_guard BEFORE INSERT OR UPDATE OR DELETE ON public.esign_envelopes FOR EACH ROW EXECUTE FUNCTION public.guard_esign_browser_write();
CREATE TRIGGER esign_recipients_browser_guard BEFORE INSERT OR UPDATE OR DELETE ON public.esign_recipients FOR EACH ROW EXECUTE FUNCTION public.guard_esign_browser_write();
CREATE TRIGGER esign_fields_browser_guard BEFORE INSERT OR UPDATE OR DELETE ON public.esign_fields FOR EACH ROW EXECUTE FUNCTION public.guard_esign_browser_write();
CREATE POLICY esign_envelopes_draft_update ON public.esign_envelopes AS RESTRICTIVE FOR UPDATE TO authenticated USING(status='draft') WITH CHECK(status='draft');
GRANT DELETE ON public.esign_envelopes TO authenticated;
CREATE POLICY esign_envelopes_draft_delete ON public.esign_envelopes FOR DELETE TO authenticated USING(status='draft' AND public.is_org_member(organization_id));
CREATE POLICY esign_recipients_draft_insert ON public.esign_recipients AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(public.esign_editable_draft(envelope_id));
CREATE POLICY esign_recipients_draft_update ON public.esign_recipients AS RESTRICTIVE FOR UPDATE TO authenticated USING(public.esign_editable_draft(envelope_id)) WITH CHECK(public.esign_editable_draft(envelope_id));
CREATE POLICY esign_recipients_draft_delete ON public.esign_recipients AS RESTRICTIVE FOR DELETE TO authenticated USING(public.esign_editable_draft(envelope_id));
CREATE POLICY esign_fields_draft_insert ON public.esign_fields AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(public.esign_editable_draft(envelope_id));
CREATE POLICY esign_fields_draft_update ON public.esign_fields AS RESTRICTIVE FOR UPDATE TO authenticated USING(public.esign_editable_draft(envelope_id)) WITH CHECK(public.esign_editable_draft(envelope_id));
CREATE POLICY esign_fields_draft_delete ON public.esign_fields AS RESTRICTIVE FOR DELETE TO authenticated USING(public.esign_editable_draft(envelope_id));
REVOKE SELECT ON public.esign_recipients FROM authenticated;
GRANT SELECT(id,envelope_id,organization_id,name,email,role,routing_order,status,token_expires_at,sent_at,viewed_at,signed_at,declined_at,decline_reason,signer_ip,signer_user_agent,signature_image_path,consent_at,created_at,updated_at,is_sender,view_count,last_viewed_at) ON public.esign_recipients TO authenticated;
CREATE OR REPLACE FUNCTION public.esign_storage_writable(p_name text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE parts text[]:=string_to_array(p_name,'/'); e record;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.organization_members WHERE organization_id::text=parts[1] AND user_id=auth.uid() AND status='active') THEN RETURN false; END IF;
 IF parts[2]='user-signatures' THEN RETURN parts[3]=auth.uid()::text; END IF;
 IF parts[2]='templates' THEN RETURN NOT EXISTS(SELECT 1 FROM public.esign_envelopes WHERE source_pdf_path=p_name AND status<>'draft'); END IF;
 IF parts[2]='envelopes' AND parts[4]='original.pdf' AND array_length(parts,1)=4 THEN SELECT * INTO e FROM public.esign_envelopes WHERE id::text=parts[3]; IF NOT FOUND THEN RETURN true; END IF; RETURN e.organization_id::text=parts[1] AND e.status='draft'; END IF;
 RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.esign_storage_writable(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.esign_storage_writable(text) TO authenticated,service_role;
CREATE POLICY esign_storage_insert_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(bucket_id<>'esign-documents' OR public.esign_storage_writable(name));
CREATE POLICY esign_storage_update_guard ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING(bucket_id<>'esign-documents' OR public.esign_storage_writable(name)) WITH CHECK(bucket_id<>'esign-documents' OR public.esign_storage_writable(name));
CREATE POLICY esign_storage_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING(bucket_id<>'esign-documents' OR public.esign_storage_writable(name));
CREATE POLICY esign_storage_read_guard ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated USING(bucket_id<>'esign-documents' OR EXISTS(SELECT 1 FROM public.organization_members WHERE organization_id::text=(storage.foldername(name))[1] AND user_id=auth.uid() AND status='active'));
CREATE POLICY esign_storage_no_anon ON storage.objects AS RESTRICTIVE FOR ALL TO anon USING(bucket_id<>'esign-documents') WITH CHECK(bucket_id<>'esign-documents');
CREATE TABLE public.esign_processing_state(organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,last_processed_at timestamptz NOT NULL);
GRANT ALL ON public.esign_processing_state TO service_role;
ALTER TABLE public.esign_processing_state ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.claim_esign_processing(p_org uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN INSERT INTO public.esign_processing_state(organization_id,last_processed_at) VALUES(p_org,now()) ON CONFLICT(organization_id) DO UPDATE SET last_processed_at=now() WHERE esign_processing_state.last_processed_at<=now()-interval '15 minutes'; RETURN FOUND; END $$;
REVOKE ALL ON FUNCTION public.claim_esign_processing(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_esign_processing(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.commit_esign_signature(p_recipient uuid,p_hash text,p_values jsonb,p_ip text,p_user_agent text,p_signature_path text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; e record; item jsonb; changed integer;
BEGIN
 SELECT * INTO r FROM public.esign_recipients WHERE id=p_recipient; IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO e FROM public.esign_envelopes WHERE id=r.envelope_id FOR UPDATE;
 SELECT * INTO r FROM public.esign_recipients WHERE id=p_recipient FOR UPDATE;
 IF e.status NOT IN ('sent','in_progress') OR (e.expires_at IS NOT NULL AND e.expires_at<=now()) OR r.role='cc' OR r.token_expires_at<=now() THEN RETURN false; END IF;
 IF e.signing_order='sequential' AND EXISTS(SELECT 1 FROM public.esign_recipients WHERE envelope_id=e.id AND role<>'cc' AND status<>'signed' AND routing_order<r.routing_order) THEN RETURN false; END IF;
 UPDATE public.esign_recipients SET status='signed',signed_at=now(),consent_at=now(),signer_ip=p_ip,signer_user_agent=p_user_agent,signature_image_path=p_signature_path WHERE id=p_recipient AND status IN ('sent','viewed') AND access_token_hash=p_hash;
 GET DIAGNOSTICS changed=ROW_COUNT; IF changed=0 THEN RETURN false; END IF;
 FOR item IN SELECT * FROM jsonb_array_elements(p_values) LOOP UPDATE public.esign_fields SET value=item->>'value',filled_at=now() WHERE id=(item->>'field_id')::uuid AND recipient_id=r.id AND envelope_id=e.id; IF NOT FOUND THEN RAISE EXCEPTION 'unknown_field'; END IF; END LOOP;
 UPDATE public.esign_envelopes SET status='in_progress' WHERE id=e.id;
 INSERT INTO public.esign_events(envelope_id,recipient_id,event_type,actor_email,ip,user_agent,metadata) VALUES(e.id,r.id,'consent_given',r.email,p_ip,p_user_agent,'{"consent":"ESIGN/UETA"}'),(e.id,r.id,'field_filled',r.email,p_ip,p_user_agent,jsonb_build_object('field_ids',(SELECT jsonb_agg(v->>'field_id') FROM jsonb_array_elements(p_values) v))),(e.id,r.id,'signed',r.email,p_ip,p_user_agent,'{}');
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.commit_esign_signature(uuid,text,jsonb,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commit_esign_signature(uuid,text,jsonb,text,text,text) TO service_role;