CREATE OR REPLACE FUNCTION public.record_esign_view(p_recipient_id uuid,p_ip text,p_user_agent text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; e record; first_view boolean;
BEGIN
 SELECT * INTO r FROM public.esign_recipients WHERE id=p_recipient_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'recipient_not_found'; END IF;
 SELECT * INTO e FROM public.esign_envelopes WHERE id=r.envelope_id FOR UPDATE;
 SELECT * INTO r FROM public.esign_recipients WHERE id=p_recipient_id FOR UPDATE;
 IF e.status NOT IN ('sent','in_progress') OR r.status NOT IN ('sent','viewed') OR r.role='cc' OR (e.expires_at IS NOT NULL AND e.expires_at<=now()) THEN RAISE EXCEPTION 'signing_session_closed'; END IF;
 IF e.signing_order='sequential' AND EXISTS(SELECT 1 FROM public.esign_recipients WHERE envelope_id=e.id AND role<>'cc' AND status<>'signed' AND routing_order<r.routing_order) THEN RAISE EXCEPTION 'not_recipients_turn'; END IF;
 IF EXISTS(SELECT 1 FROM public.esign_events WHERE recipient_id=r.id AND event_type='viewed' AND created_at>now()-interval '30 seconds' AND ip IS NOT DISTINCT FROM p_ip AND user_agent IS NOT DISTINCT FROM p_user_agent) THEN RETURN; END IF;
 first_view:=r.viewed_at IS NULL;
 UPDATE public.esign_recipients SET status='viewed',viewed_at=COALESCE(viewed_at,now()),last_viewed_at=now(),view_count=view_count+1 WHERE id=r.id;
 INSERT INTO public.esign_events(envelope_id,recipient_id,event_type,actor_email,ip,user_agent,metadata) VALUES(e.id,r.id,'viewed',r.email,p_ip,p_user_agent,jsonb_build_object('first_view',first_view));
 UPDATE public.esign_envelopes SET status='in_progress' WHERE id=e.id AND status='sent';
END $$;
REVOKE ALL ON FUNCTION public.record_esign_view(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_esign_view(uuid,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.decline_esign_signature(p_recipient uuid,p_hash text,p_reason text,p_ip text,p_user_agent text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; e record; changed integer;
BEGIN
 SELECT * INTO r FROM public.esign_recipients WHERE id=p_recipient; IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO e FROM public.esign_envelopes WHERE id=r.envelope_id FOR UPDATE;
 SELECT * INTO r FROM public.esign_recipients WHERE id=p_recipient FOR UPDATE;
 IF e.status NOT IN ('sent','in_progress') OR r.role='cc' OR (e.expires_at IS NOT NULL AND e.expires_at<=now()) OR r.token_expires_at<=now() THEN RETURN false; END IF;
 IF e.signing_order='sequential' AND EXISTS(SELECT 1 FROM public.esign_recipients WHERE envelope_id=e.id AND role<>'cc' AND status<>'signed' AND routing_order<r.routing_order) THEN RETURN false; END IF;
 UPDATE public.esign_recipients SET status='declined',declined_at=now(),decline_reason=p_reason WHERE id=r.id AND status IN ('sent','viewed') AND access_token_hash=p_hash;
 GET DIAGNOSTICS changed=ROW_COUNT; IF changed=0 THEN RETURN false; END IF;
 UPDATE public.esign_envelopes SET status='declined' WHERE id=e.id;
 INSERT INTO public.esign_events(envelope_id,recipient_id,event_type,actor_email,ip,user_agent,metadata) VALUES(e.id,r.id,'declined',r.email,p_ip,p_user_agent,jsonb_build_object('reason',p_reason));
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.decline_esign_signature(uuid,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.decline_esign_signature(uuid,text,text,text,text) TO service_role;