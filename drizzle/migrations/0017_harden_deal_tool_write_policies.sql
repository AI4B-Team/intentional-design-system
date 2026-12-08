ALTER POLICY "Users manage own buyers" ON public.cash_buyers
  WITH CHECK (auth.uid() = user_id AND (organization_id IS NULL OR public.is_org_member(organization_id)));

ALTER POLICY "Users manage own comps" ON public.comps
  WITH CHECK ((organization_id IS NULL AND auth.uid() = user_id) OR organization_id = ANY(public.user_org_ids()));

DROP POLICY "Users manage own market data" ON public.market_data;
CREATE POLICY "Users manage own market data" ON public.market_data
  FOR SELECT TO authenticated
  USING ((auth.uid() = user_id) OR (user_id IS NULL) OR (organization_id = ANY(public.user_org_ids())));
CREATE POLICY "Users insert own market data" ON public.market_data
  FOR INSERT TO authenticated
  WITH CHECK ((organization_id IS NULL AND auth.uid() = user_id) OR organization_id = ANY(public.user_org_ids()));
CREATE POLICY "Users update own market data" ON public.market_data
  FOR UPDATE TO authenticated
  USING ((auth.uid() = user_id) OR organization_id = ANY(public.user_org_ids()))
  WITH CHECK ((organization_id IS NULL AND auth.uid() = user_id) OR organization_id = ANY(public.user_org_ids()));
CREATE POLICY "Users delete own market data" ON public.market_data
  FOR DELETE TO authenticated
  USING ((auth.uid() = user_id) OR organization_id = ANY(public.user_org_ids()));

ALTER POLICY "Users can insert comp searches" ON public.comp_searches
  WITH CHECK (auth.uid() = user_id AND (organization_id IS NULL OR organization_id = ANY(public.user_org_ids())));

ALTER POLICY "Users can create offer batches" ON public.offer_batches
  WITH CHECK (auth.uid() = user_id AND (organization_id IS NULL OR organization_id = ANY(public.user_org_ids())));