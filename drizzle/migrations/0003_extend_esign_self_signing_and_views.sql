ALTER TABLE public.esign_envelopes
  ADD COLUMN self_sign_mode text NOT NULL DEFAULT 'none',
  ADD CONSTRAINT esign_envelopes_self_sign_mode_check CHECK (self_sign_mode IN ('none', 'auto', 'manual'));

ALTER TABLE public.esign_recipients
  ADD COLUMN is_sender boolean NOT NULL DEFAULT false,
  ADD COLUMN view_count integer NOT NULL DEFAULT 0 CHECK (view_count >= 0),
  ADD COLUMN last_viewed_at timestamptz;

CREATE TABLE public.esign_user_signatures (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  signature_image_path text NOT NULL,
  initials_image_path text,
  typed_name text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.esign_user_signatures TO authenticated;
GRANT ALL ON public.esign_user_signatures TO service_role;
ALTER TABLE public.esign_user_signatures ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own esign signature" ON public.esign_user_signatures FOR SELECT TO authenticated USING (user_id = auth.uid() AND public.is_org_member(organization_id));
CREATE POLICY "Users can save their own esign signature" ON public.esign_user_signatures FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND public.is_org_member(organization_id));
CREATE POLICY "Users can update their own esign signature" ON public.esign_user_signatures FOR UPDATE TO authenticated USING (user_id = auth.uid() AND public.is_org_member(organization_id)) WITH CHECK (user_id = auth.uid() AND public.is_org_member(organization_id));
CREATE POLICY "Users can delete their own esign signature" ON public.esign_user_signatures FOR DELETE TO authenticated USING (user_id = auth.uid() AND public.is_org_member(organization_id));

CREATE INDEX esign_recipients_envelope_views_idx ON public.esign_recipients(envelope_id, last_viewed_at) WHERE last_viewed_at IS NOT NULL;
CREATE INDEX esign_user_signatures_org_idx ON public.esign_user_signatures(organization_id);

CREATE TRIGGER esign_user_signatures_updated_at BEFORE UPDATE ON public.esign_user_signatures FOR EACH ROW EXECUTE FUNCTION public.set_esign_updated_at();