CREATE OR REPLACE FUNCTION public.esign_parent_deleted(p_org uuid, p_envelope uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT NOT EXISTS(SELECT 1 FROM public.organizations WHERE id=p_org) OR (p_envelope IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.esign_envelopes WHERE id=p_envelope)); $$;
REVOKE ALL ON FUNCTION public.esign_parent_deleted(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.esign_parent_deleted(uuid,uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.guard_esign_envelope_delete() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF OLD.status<>'draft' AND NOT (pg_trigger_depth()>1 AND public.esign_parent_deleted(OLD.organization_id,NULL)) THEN RAISE EXCEPTION 'sent_envelopes_cannot_be_deleted' USING ERRCODE='42501'; END IF; RETURN OLD; END $$;
REVOKE ALL ON FUNCTION public.guard_esign_envelope_delete() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_esign_envelope_delete() TO service_role;
CREATE OR REPLACE FUNCTION public.guard_esign_browser_write() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE e record; r record; protected text[];
BEGIN
 IF TG_OP='DELETE' AND pg_trigger_depth()>1 THEN
  IF TG_TABLE_NAME='esign_envelopes' THEN
   IF public.esign_parent_deleted(OLD.organization_id,NULL) THEN RETURN OLD; END IF;
  ELSE
   SELECT * INTO e FROM public.esign_envelopes WHERE id=OLD.envelope_id;
   IF public.esign_parent_deleted(COALESCE((to_jsonb(OLD)->>'organization_id')::uuid,e.organization_id),OLD.envelope_id) THEN RETURN OLD; END IF;
  END IF;
 END IF;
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
CREATE OR REPLACE FUNCTION public.prevent_esign_event_mutation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF TG_OP='DELETE' AND pg_trigger_depth()>1 AND NOT EXISTS(SELECT 1 FROM public.esign_envelopes WHERE id=OLD.envelope_id) THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'esign_events is append-only' USING ERRCODE='42501';
END $$;
REVOKE ALL ON FUNCTION public.prevent_esign_event_mutation() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_esign_event_mutation() TO service_role;