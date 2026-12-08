CREATE OR REPLACE FUNCTION public.process_esign_expirations()
RETURNS integer
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH expired AS (
    UPDATE public.esign_envelopes
    SET status = 'expired', updated_at = now()
    WHERE status IN ('sent', 'in_progress')
      AND expires_at IS NOT NULL
      AND expires_at <= now()
    RETURNING id, expires_at
  ), invalidated AS (
    UPDATE public.esign_recipients
    SET access_token_hash = NULL, token_expires_at = NULL, updated_at = now()
    WHERE envelope_id IN (SELECT id FROM expired)
    RETURNING id
  ), audited AS (
    INSERT INTO public.esign_events (envelope_id, event_type, metadata)
    SELECT id, 'expired', jsonb_build_object('expires_at', expires_at)
    FROM expired
    RETURNING id
  )
  SELECT count(*)::integer FROM expired;
$$;

REVOKE ALL ON FUNCTION public.process_esign_expirations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_esign_expirations() TO service_role;

SELECT cron.schedule(
  'esign-expirations-hourly',
  '41 * * * *',
  'SELECT public.process_esign_expirations();'
);