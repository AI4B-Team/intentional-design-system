REVOKE ALL ON public.esign_templates,public.esign_envelopes,public.esign_recipients,public.esign_fields,public.esign_events,public.esign_user_signatures,public.esign_processing_state FROM anon;
REVOKE TRUNCATE,REFERENCES,TRIGGER ON public.esign_templates,public.esign_envelopes,public.esign_recipients,public.esign_fields,public.esign_events,public.esign_user_signatures FROM authenticated;
GRANT DELETE ON public.esign_recipients,public.esign_fields TO authenticated;
CREATE POLICY esign_recipients_draft_remove ON public.esign_recipients FOR DELETE TO authenticated USING(public.esign_editable_draft(envelope_id));
CREATE POLICY esign_fields_draft_remove ON public.esign_fields FOR DELETE TO authenticated USING(public.esign_editable_draft(envelope_id));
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
  IF NOT FOUND THEN
   IF TG_OP='DELETE' AND pg_trigger_depth()>1 THEN RETURN OLD; END IF;
   RAISE EXCEPTION 'only_drafts_are_editable' USING ERRCODE='42501';
  END IF;
  IF e.status<>'draft' THEN RAISE EXCEPTION 'only_drafts_are_editable' USING ERRCODE='42501'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF TG_TABLE_NAME='esign_recipients' THEN
   protected:=ARRAY['access_token_hash','token_expires_at','status','sent_at','viewed_at','view_count','last_viewed_at','signed_at','signer_ip','signer_user_agent','consent_at','signature_image_path','declined_at','decline_reason'];
  ELSE
   SELECT * INTO r FROM public.esign_recipients WHERE id=NEW.recipient_id;
   IF r.envelope_id IS DISTINCT FROM NEW.envelope_id THEN RAISE EXCEPTION 'field_recipient_mismatch' USING ERRCODE='42501'; END IF;
   IF NOT (r.is_sender AND e.created_by=auth.uid()) THEN
    IF NEW.value IS NOT NULL OR NEW.filled_at IS NOT NULL THEN RAISE EXCEPTION 'protected_signing_metadata' USING ERRCODE='42501'; END IF;
    protected:=ARRAY['value','filled_at'];
   ELSE protected:=ARRAY[]::text[]; END IF;
  END IF;
 END IF;
 IF TG_OP='INSERT' THEN
  IF TG_TABLE_NAME='esign_recipients' THEN
   IF NEW.status<>'pending' OR NEW.view_count<>0 THEN RAISE EXCEPTION 'protected_signing_metadata' USING ERRCODE='42501'; END IF;
  END IF;
  IF EXISTS(SELECT 1 FROM unnest(protected) k WHERE k NOT IN ('status','view_count') AND (to_jsonb(NEW)->k) IS DISTINCT FROM 'null'::jsonb) THEN RAISE EXCEPTION 'protected_signing_metadata' USING ERRCODE='42501'; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM unnest(protected || ARRAY['id','organization_id','envelope_id','created_by']) k WHERE (to_jsonb(NEW)->k) IS DISTINCT FROM (to_jsonb(OLD)->k)) THEN RAISE EXCEPTION 'protected_signing_metadata' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_esign_browser_write() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_esign_browser_write() TO service_role;