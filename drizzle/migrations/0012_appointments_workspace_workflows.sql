ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS contact_id uuid REFERENCES public.deal_sources(id), ADD COLUMN IF NOT EXISTS title text, ADD COLUMN IF NOT EXISTS reminder_minutes integer, ADD COLUMN IF NOT EXISTS reminder_sent_at timestamptz;
ALTER TABLE public.appointments ALTER COLUMN property_id DROP NOT NULL;
UPDATE public.appointments a SET organization_id=p.organization_id FROM public.properties p WHERE a.property_id=p.id AND a.organization_id IS NULL AND p.organization_id IS NOT NULL;
UPDATE public.appointments a SET organization_id=(SELECT m.organization_id FROM public.organization_members m WHERE m.user_id=a.created_by AND m.status='active' ORDER BY m.joined_at DESC NULLS LAST,m.organization_id LIMIT 1) WHERE a.organization_id IS NULL AND a.created_by IS NOT NULL;
UPDATE public.appointments SET status='scheduled' WHERE status IS NULL;
ALTER TABLE public.appointments ADD CONSTRAINT appointments_status_valid CHECK (status IN ('scheduled','completed','cancelled','no_show')) NOT VALID;
ALTER TABLE public.appointments ADD CONSTRAINT appointments_duration_valid CHECK (duration_minutes BETWEEN 1 AND 1440) NOT VALID;
ALTER TABLE public.appointments ADD CONSTRAINT appointments_reminder_valid CHECK (reminder_minutes IS NULL OR reminder_minutes IN (60,1440)) NOT VALID;
CREATE INDEX IF NOT EXISTS appointments_org_time_idx ON public.appointments(organization_id,scheduled_time);
CREATE INDEX IF NOT EXISTS appointments_contact_idx ON public.appointments(contact_id);
GRANT SELECT,INSERT,UPDATE ON public.appointments TO authenticated;
GRANT ALL ON public.appointments TO service_role;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can delete appointments for their properties" ON public.appointments;
DROP POLICY IF EXISTS "Users can insert appointments for their properties" ON public.appointments;
DROP POLICY IF EXISTS "Users can update appointments for their properties" ON public.appointments;
DROP POLICY IF EXISTS "Users can view appointments for their properties" ON public.appointments;
DROP POLICY IF EXISTS "Workspace members manage appointments" ON public.appointments;
CREATE POLICY appointments_members_read ON public.appointments FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY appointments_members_insert ON public.appointments FOR INSERT TO authenticated WITH CHECK (public.is_org_member(organization_id));
CREATE POLICY appointments_members_update ON public.appointments FOR UPDATE TO authenticated USING (public.is_org_member(organization_id)) WITH CHECK (public.is_org_member(organization_id));
CREATE OR REPLACE FUNCTION public.appointments_validate_links() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF TG_OP='UPDATE' AND NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN RAISE EXCEPTION 'appointment_workspace_immutable' USING ERRCODE='23514'; END IF;
 IF NEW.property_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.properties WHERE id=NEW.property_id AND organization_id=NEW.organization_id) THEN RAISE EXCEPTION 'property_not_in_workspace' USING ERRCODE='23514'; END IF;
 IF NEW.contact_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.deal_sources WHERE id=NEW.contact_id AND organization_id=NEW.organization_id) THEN RAISE EXCEPTION 'contact_not_in_workspace' USING ERRCODE='23514'; END IF;
 IF NEW.assigned_to IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.organization_members WHERE user_id::text=NEW.assigned_to AND organization_id=NEW.organization_id AND status='active') AND (TG_OP='INSERT' OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to) THEN RAISE EXCEPTION 'assignee_not_in_workspace' USING ERRCODE='23514'; END IF;
 IF NEW.status='completed' AND coalesce(btrim(NEW.outcome),'')='' AND (TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status) THEN RAISE EXCEPTION 'completion_requires_outcome' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND (NEW.scheduled_time IS DISTINCT FROM OLD.scheduled_time OR NEW.reminder_minutes IS DISTINCT FROM OLD.reminder_minutes OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to) THEN NEW.reminder_sent_at:=NULL; END IF;
 RETURN NEW; END $$;
CREATE TRIGGER appointments_validate_links BEFORE INSERT OR UPDATE ON public.appointments FOR EACH ROW EXECUTE FUNCTION public.appointments_validate_links();
CREATE OR REPLACE FUNCTION public.appointment_in_app_reminders(p_org uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE a record; n integer:=0; BEGIN
 IF auth.uid() IS NULL OR NOT public.is_org_member(p_org) THEN RAISE EXCEPTION 'not_a_member' USING ERRCODE='42501'; END IF;
 FOR a IN SELECT * FROM public.appointments WHERE organization_id=p_org AND status='scheduled' AND reminder_minutes IS NOT NULL AND reminder_sent_at IS NULL AND scheduled_time>now() AND scheduled_time<=now()+make_interval(mins=>reminder_minutes) AND coalesce(assigned_to,created_by::text)=auth.uid()::text FOR UPDATE SKIP LOCKED LOOP
 INSERT INTO public.notifications(user_id,organization_id,type,title,message,link) VALUES(auth.uid(),p_org,'appointment','Appointment Reminder',coalesce(a.title,a.appointment_type,'Appointment') || ' at ' || to_char(a.scheduled_time AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI') || ' UTC','/appointments?appointment='||a.id);
 UPDATE public.appointments SET reminder_sent_at=now() WHERE id=a.id; n:=n+1;
 END LOOP; RETURN n; END $$;
REVOKE ALL ON FUNCTION public.appointment_in_app_reminders(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.appointment_in_app_reminders(uuid) TO authenticated;