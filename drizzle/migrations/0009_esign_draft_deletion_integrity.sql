CREATE OR REPLACE FUNCTION public.guard_esign_envelope_delete() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF OLD.status<>'draft' THEN RAISE EXCEPTION 'sent_envelopes_cannot_be_deleted' USING ERRCODE='42501'; END IF; RETURN OLD; END $$;
CREATE TRIGGER esign_envelope_delete_integrity BEFORE DELETE ON public.esign_envelopes FOR EACH ROW EXECUTE FUNCTION public.guard_esign_envelope_delete();
REVOKE ALL ON FUNCTION public.guard_esign_envelope_delete() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_esign_envelope_delete() TO service_role;
CREATE OR REPLACE FUNCTION public.prevent_esign_event_mutation() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 -- Only draft-envelope cascades can reach here: the envelope delete guard
 -- rejects deletion of every sent or terminal envelope, for every role.
 IF TG_OP='DELETE' AND pg_trigger_depth()>1 AND NOT EXISTS(SELECT 1 FROM public.esign_envelopes WHERE id=OLD.envelope_id) THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'esign_events is append-only' USING ERRCODE='42501';
END $$;
REVOKE ALL ON FUNCTION public.prevent_esign_event_mutation() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_esign_event_mutation() TO service_role;