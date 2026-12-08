CREATE TYPE public.esign_envelope_status AS ENUM ('draft', 'sent', 'in_progress', 'completed', 'declined', 'voided', 'expired');
CREATE TYPE public.esign_signing_order AS ENUM ('sequential', 'parallel');
CREATE TYPE public.esign_recipient_role AS ENUM ('signer', 'cc', 'approver');
CREATE TYPE public.esign_recipient_status AS ENUM ('pending', 'sent', 'viewed', 'signed', 'declined');
CREATE TYPE public.esign_field_type AS ENUM ('signature', 'initials', 'date_signed', 'text', 'checkbox', 'name', 'email');

CREATE TABLE public.esign_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  name text NOT NULL,
  description text,
  category text NOT NULL DEFAULT 'other',
  source_pdf_path text NOT NULL,
  page_count integer NOT NULL CHECK (page_count > 0),
  fields jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(fields) = 'array'),
  roles jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(roles) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.esign_templates TO authenticated;
GRANT ALL ON public.esign_templates TO service_role;
ALTER TABLE public.esign_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active members can view esign templates" ON public.esign_templates FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "Active members can create esign templates" ON public.esign_templates FOR INSERT TO authenticated WITH CHECK (public.is_org_member(organization_id) AND created_by = auth.uid());
CREATE POLICY "Active members can update esign templates" ON public.esign_templates FOR UPDATE TO authenticated USING (public.is_org_member(organization_id)) WITH CHECK (public.is_org_member(organization_id));

CREATE TABLE public.esign_envelopes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  title text NOT NULL,
  message text,
  status public.esign_envelope_status NOT NULL DEFAULT 'draft',
  signing_order public.esign_signing_order NOT NULL DEFAULT 'sequential',
  source_pdf_path text NOT NULL,
  page_count integer NOT NULL CHECK (page_count > 0),
  completed_pdf_path text,
  certificate_pdf_path text,
  template_id uuid REFERENCES public.esign_templates(id) ON DELETE SET NULL,
  property_id uuid REFERENCES public.properties(id) ON DELETE SET NULL,
  expires_at timestamptz,
  reminder_frequency_days integer CHECK (reminder_frequency_days IS NULL OR reminder_frequency_days > 0),
  last_reminder_at timestamptz,
  sent_at timestamptz,
  completed_at timestamptz,
  voided_at timestamptz,
  void_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id)
);
GRANT SELECT, INSERT, UPDATE ON public.esign_envelopes TO authenticated;
GRANT ALL ON public.esign_envelopes TO service_role;
ALTER TABLE public.esign_envelopes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active members can view esign envelopes" ON public.esign_envelopes FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "Active members can create esign envelopes" ON public.esign_envelopes FOR INSERT TO authenticated WITH CHECK (public.is_org_member(organization_id) AND created_by = auth.uid());
CREATE POLICY "Active members can update esign envelopes" ON public.esign_envelopes FOR UPDATE TO authenticated USING (public.is_org_member(organization_id)) WITH CHECK (public.is_org_member(organization_id));

CREATE TABLE public.esign_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  envelope_id uuid NOT NULL,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text NOT NULL,
  role public.esign_recipient_role NOT NULL DEFAULT 'signer',
  routing_order integer NOT NULL DEFAULT 1 CHECK (routing_order > 0),
  status public.esign_recipient_status NOT NULL DEFAULT 'pending',
  access_token_hash text CHECK (access_token_hash IS NULL OR access_token_hash ~ '^[0-9a-f]{64}$'),
  token_expires_at timestamptz,
  sent_at timestamptz,
  viewed_at timestamptz,
  signed_at timestamptz,
  declined_at timestamptz,
  decline_reason text,
  signer_ip text,
  signer_user_agent text,
  signature_image_path text,
  consent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, envelope_id),
  CONSTRAINT esign_recipients_envelope_org_fk FOREIGN KEY (envelope_id, organization_id) REFERENCES public.esign_envelopes(id, organization_id) ON DELETE CASCADE,
  CONSTRAINT esign_recipients_token_unique UNIQUE (access_token_hash)
);
GRANT SELECT, INSERT, UPDATE ON public.esign_recipients TO authenticated;
GRANT ALL ON public.esign_recipients TO service_role;
ALTER TABLE public.esign_recipients ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active members can view esign recipients" ON public.esign_recipients FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "Active members can create esign recipients" ON public.esign_recipients FOR INSERT TO authenticated WITH CHECK (public.is_org_member(organization_id));
CREATE POLICY "Active members can update esign recipients" ON public.esign_recipients FOR UPDATE TO authenticated USING (public.is_org_member(organization_id)) WITH CHECK (public.is_org_member(organization_id));

CREATE TABLE public.esign_fields (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  envelope_id uuid NOT NULL,
  recipient_id uuid NOT NULL,
  type public.esign_field_type NOT NULL,
  page integer NOT NULL CHECK (page > 0),
  x real NOT NULL CHECK (x >= 0 AND x <= 1),
  y real NOT NULL CHECK (y >= 0 AND y <= 1),
  width real NOT NULL CHECK (width > 0 AND width <= 1),
  height real NOT NULL CHECK (height > 0 AND height <= 1),
  required boolean NOT NULL DEFAULT true,
  label text,
  value text,
  filled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT esign_fields_envelope_fk FOREIGN KEY (envelope_id) REFERENCES public.esign_envelopes(id) ON DELETE CASCADE,
  CONSTRAINT esign_fields_recipient_envelope_fk FOREIGN KEY (recipient_id, envelope_id) REFERENCES public.esign_recipients(id, envelope_id) ON DELETE CASCADE,
  CONSTRAINT esign_fields_within_page CHECK (x + width <= 1 AND y + height <= 1)
);
GRANT SELECT, INSERT, UPDATE ON public.esign_fields TO authenticated;
GRANT ALL ON public.esign_fields TO service_role;
ALTER TABLE public.esign_fields ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active members can view esign fields" ON public.esign_fields FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.esign_envelopes e WHERE e.id = envelope_id AND public.is_org_member(e.organization_id)));
CREATE POLICY "Active members can create esign fields" ON public.esign_fields FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.esign_envelopes e WHERE e.id = envelope_id AND public.is_org_member(e.organization_id)));
CREATE POLICY "Active members can update esign fields" ON public.esign_fields FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM public.esign_envelopes e WHERE e.id = envelope_id AND public.is_org_member(e.organization_id))) WITH CHECK (EXISTS (SELECT 1 FROM public.esign_envelopes e WHERE e.id = envelope_id AND public.is_org_member(e.organization_id)));

CREATE TABLE public.esign_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  envelope_id uuid NOT NULL REFERENCES public.esign_envelopes(id) ON DELETE CASCADE,
  recipient_id uuid REFERENCES public.esign_recipients(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('created', 'sent', 'delivered', 'email_sent', 'email_failed', 'viewed', 'consent_given', 'field_filled', 'signed', 'declined', 'voided', 'reminder_sent', 'completed', 'downloaded', 'resent', 'expired')),
  actor_email text,
  ip text,
  user_agent text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.esign_events TO authenticated;
GRANT ALL ON public.esign_events TO service_role;
ALTER TABLE public.esign_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active members can view esign events" ON public.esign_events FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.esign_envelopes e WHERE e.id = envelope_id AND public.is_org_member(e.organization_id)));
CREATE POLICY "Active members can append esign events" ON public.esign_events FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.esign_envelopes e WHERE e.id = envelope_id AND public.is_org_member(e.organization_id)));

CREATE INDEX esign_templates_org_idx ON public.esign_templates(organization_id);
CREATE INDEX esign_templates_created_by_idx ON public.esign_templates(created_by);
CREATE INDEX esign_envelopes_org_status_idx ON public.esign_envelopes(organization_id, status);
CREATE INDEX esign_envelopes_created_by_idx ON public.esign_envelopes(created_by);
CREATE INDEX esign_envelopes_template_idx ON public.esign_envelopes(template_id) WHERE template_id IS NOT NULL;
CREATE INDEX esign_envelopes_property_idx ON public.esign_envelopes(property_id) WHERE property_id IS NOT NULL;
CREATE INDEX esign_envelopes_expires_idx ON public.esign_envelopes(expires_at) WHERE expires_at IS NOT NULL;
CREATE INDEX esign_recipients_envelope_routing_idx ON public.esign_recipients(envelope_id, routing_order);
CREATE INDEX esign_recipients_org_idx ON public.esign_recipients(organization_id);
CREATE INDEX esign_recipients_status_idx ON public.esign_recipients(status);
CREATE INDEX esign_fields_envelope_idx ON public.esign_fields(envelope_id);
CREATE INDEX esign_fields_recipient_idx ON public.esign_fields(recipient_id);
CREATE INDEX esign_events_envelope_created_idx ON public.esign_events(envelope_id, created_at);
CREATE INDEX esign_events_recipient_idx ON public.esign_events(recipient_id) WHERE recipient_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_esign_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER esign_templates_updated_at BEFORE UPDATE ON public.esign_templates FOR EACH ROW EXECUTE FUNCTION public.set_esign_updated_at();
CREATE TRIGGER esign_envelopes_updated_at BEFORE UPDATE ON public.esign_envelopes FOR EACH ROW EXECUTE FUNCTION public.set_esign_updated_at();
CREATE TRIGGER esign_recipients_updated_at BEFORE UPDATE ON public.esign_recipients FOR EACH ROW EXECUTE FUNCTION public.set_esign_updated_at();
CREATE TRIGGER esign_fields_updated_at BEFORE UPDATE ON public.esign_fields FOR EACH ROW EXECUTE FUNCTION public.set_esign_updated_at();

CREATE OR REPLACE FUNCTION public.prevent_esign_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'esign_events is append-only';
END;
$$;

CREATE TRIGGER esign_events_append_only BEFORE UPDATE OR DELETE ON public.esign_events FOR EACH ROW EXECUTE FUNCTION public.prevent_esign_event_mutation();

CREATE POLICY "Active members can read esign documents" ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'esign-documents' AND EXISTS (
    SELECT 1 FROM public.organization_members om
    WHERE om.user_id = auth.uid() AND om.status = 'active'
      AND om.organization_id::text = (storage.foldername(name))[1]
  )
);
CREATE POLICY "Active members can upload esign documents" ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'esign-documents' AND EXISTS (
    SELECT 1 FROM public.organization_members om
    WHERE om.user_id = auth.uid() AND om.status = 'active'
      AND om.organization_id::text = (storage.foldername(name))[1]
  )
);
CREATE POLICY "Active members can update esign documents" ON storage.objects FOR UPDATE TO authenticated USING (
  bucket_id = 'esign-documents' AND EXISTS (
    SELECT 1 FROM public.organization_members om
    WHERE om.user_id = auth.uid() AND om.status = 'active'
      AND om.organization_id::text = (storage.foldername(name))[1]
  )
) WITH CHECK (
  bucket_id = 'esign-documents' AND EXISTS (
    SELECT 1 FROM public.organization_members om
    WHERE om.user_id = auth.uid() AND om.status = 'active'
      AND om.organization_id::text = (storage.foldername(name))[1]
  )
);
CREATE POLICY "Active members can delete esign documents" ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'esign-documents' AND EXISTS (
    SELECT 1 FROM public.organization_members om
    WHERE om.user_id = auth.uid() AND om.status = 'active'
      AND om.organization_id::text = (storage.foldername(name))[1]
  )
);