CREATE OR REPLACE FUNCTION public.record_esign_view(p_recipient_id uuid, p_ip text, p_user_agent text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.esign_recipients; first_view boolean;
BEGIN
 SELECT * INTO r FROM public.esign_recipients WHERE id = p_recipient_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'recipient_not_found'; END IF;
 IF EXISTS (SELECT 1 FROM public.esign_events WHERE recipient_id = r.id AND event_type = 'viewed' AND created_at > now() - interval '30 seconds' AND ip IS NOT DISTINCT FROM p_ip AND user_agent IS NOT DISTINCT FROM p_user_agent) THEN RETURN; END IF;
 first_view := r.viewed_at IS NULL;
 UPDATE public.esign_recipients SET status='viewed', viewed_at=COALESCE(viewed_at, now()), last_viewed_at=now(), view_count=COALESCE(view_count,0)+1 WHERE id=r.id;
 INSERT INTO public.esign_events(envelope_id,recipient_id,event_type,actor_email,ip,user_agent,metadata) VALUES(r.envelope_id,r.id,'viewed',r.email,p_ip,p_user_agent,jsonb_build_object('first_view',first_view));
 UPDATE public.esign_envelopes SET status='in_progress' WHERE id=r.envelope_id AND status='sent';
END $$;
REVOKE ALL ON FUNCTION public.record_esign_view(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_esign_view(uuid,text,text) TO service_role;