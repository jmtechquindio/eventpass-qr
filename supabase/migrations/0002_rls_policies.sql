-- 0002_rls_policies.sql
-- Strict Multi-Tenant Row Level Security & Storage Policies

-- Helper functions (SECURITY DEFINER to avoid RLS recursion)
CREATE OR REPLACE FUNCTION public.is_superadmin(p_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_uid AND is_superadmin = true
  );
$$;

CREATE OR REPLACE FUNCTION public.has_org_role(p_uid uuid, p_org_id uuid, p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_superadmin(p_uid) OR EXISTS (
    SELECT 1 FROM public.organization_members
    WHERE user_id = p_uid
      AND organization_id = p_org_id
      AND role = ANY(p_roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.has_event_role(p_uid uuid, p_event_id uuid, p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_superadmin(p_uid)
    OR EXISTS (
      SELECT 1 FROM public.events e
      JOIN public.organization_members om ON om.organization_id = e.organization_id
      WHERE e.id = p_event_id
        AND om.user_id = p_uid
        AND om.role = ANY(p_roles)
    )
    OR EXISTS (
      SELECT 1 FROM public.event_staff es
      WHERE es.event_id = p_event_id
        AND es.user_id = p_uid
        AND es.role = ANY(p_roles)
    );
$$;

-- Enable RLS on all tables
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_branding ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registration_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.check_ins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_notifications ENABLE ROW LEVEL SECURITY;

-- PROFILES
CREATE POLICY "profiles_select_own_or_superadmin" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_superadmin(auth.uid()));

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id AND is_superadmin = (SELECT p.is_superadmin FROM public.profiles p WHERE p.id = auth.uid()));

-- ORGANIZATIONS
CREATE POLICY "orgs_select_members" ON public.organizations
  FOR SELECT USING (
    public.has_org_role(auth.uid(), id, ARRAY['org_admin', 'event_coordinator', 'access_staff'])
  );

CREATE POLICY "orgs_insert_authenticated" ON public.organizations
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "orgs_update_admin" ON public.organizations
  FOR UPDATE USING (public.has_org_role(auth.uid(), id, ARRAY['org_admin']));

CREATE POLICY "orgs_delete_superadmin" ON public.organizations
  FOR DELETE USING (public.is_superadmin(auth.uid()));

-- ORGANIZATION MEMBERS
CREATE POLICY "org_members_select" ON public.organization_members
  FOR SELECT USING (
    user_id = auth.uid()
    OR public.has_org_role(auth.uid(), organization_id, ARRAY['org_admin'])
  );

CREATE POLICY "org_members_manage_admin" ON public.organization_members
  FOR ALL USING (public.has_org_role(auth.uid(), organization_id, ARRAY['org_admin']))
  WITH CHECK (public.has_org_role(auth.uid(), organization_id, ARRAY['org_admin']));

-- EVENTS
CREATE POLICY "events_select_authorized" ON public.events
  FOR SELECT USING (
    public.has_event_role(auth.uid(), id, ARRAY['org_admin', 'event_coordinator', 'access_staff'])
  );

CREATE POLICY "events_insert_org_admin" ON public.events
  FOR INSERT WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, ARRAY['org_admin'])
  );

CREATE POLICY "events_update_admin_coord" ON public.events
  FOR UPDATE USING (
    public.has_event_role(auth.uid(), id, ARRAY['org_admin', 'event_coordinator'])
  );

CREATE POLICY "events_delete_org_admin" ON public.events
  FOR DELETE USING (
    public.has_org_role(auth.uid(), organization_id, ARRAY['org_admin'])
  );

-- EVENT STAFF
CREATE POLICY "event_staff_select" ON public.event_staff
  FOR SELECT USING (
    user_id = auth.uid()
    OR public.has_event_role(auth.uid(), event_id, ARRAY['org_admin', 'event_coordinator'])
  );

CREATE POLICY "event_staff_manage" ON public.event_staff
  FOR ALL USING (public.has_event_role(auth.uid(), event_id, ARRAY['org_admin', 'event_coordinator']))
  WITH CHECK (public.has_event_role(auth.uid(), event_id, ARRAY['org_admin', 'event_coordinator']));

-- EVENT BRANDING
CREATE POLICY "branding_select_authorized" ON public.event_branding
  FOR SELECT USING (
    public.has_event_role(auth.uid(), event_id, ARRAY['org_admin', 'event_coordinator', 'access_staff'])
  );

CREATE POLICY "branding_manage_admin_coord" ON public.event_branding
  FOR ALL USING (public.has_event_role(auth.uid(), event_id, ARRAY['org_admin', 'event_coordinator']))
  WITH CHECK (public.has_event_role(auth.uid(), event_id, ARRAY['org_admin', 'event_coordinator']));

-- REGISTRATION FIELDS
CREATE POLICY "reg_fields_select_authorized" ON public.registration_fields
  FOR SELECT USING (
    public.has_event_role(auth.uid(), event_id, ARRAY['org_admin', 'event_coordinator'])
  );

CREATE POLICY "reg_fields_manage_admin_coord" ON public.registration_fields
  FOR ALL USING (public.has_event_role(auth.uid(), event_id, ARRAY['org_admin', 'event_coordinator']))
  WITH CHECK (public.has_event_role(auth.uid(), event_id, ARRAY['org_admin', 'event_coordinator']));

-- ATTENDEES (access_staff can read minimal attendee info for manual lookup in their org/event, cannot modify)
CREATE POLICY "attendees_select_authorized" ON public.attendees
  FOR SELECT USING (
    public.has_org_role(auth.uid(), organization_id, ARRAY['org_admin', 'event_coordinator', 'access_staff'])
    OR EXISTS (
      SELECT 1 FROM public.registrations r
      WHERE r.attendee_id = attendees.id
        AND public.has_event_role(auth.uid(), r.event_id, ARRAY['event_coordinator', 'access_staff'])
    )
  );

CREATE POLICY "attendees_manage_admin_coord" ON public.attendees
  FOR ALL USING (public.has_org_role(auth.uid(), organization_id, ARRAY['org_admin', 'event_coordinator']))
  WITH CHECK (public.has_org_role(auth.uid(), organization_id, ARRAY['org_admin', 'event_coordinator']));

-- REGISTRATIONS (access_staff can only SELECT, never INSERT/UPDATE/DELETE)
CREATE POLICY "registrations_select_authorized" ON public.registrations
  FOR SELECT USING (
    public.has_event_role(auth.uid(), event_id, ARRAY['org_admin', 'event_coordinator', 'access_staff'])
  );

CREATE POLICY "registrations_manage_admin_coord" ON public.registrations
  FOR ALL USING (public.has_event_role(auth.uid(), event_id, ARRAY['org_admin', 'event_coordinator']))
  WITH CHECK (public.has_event_role(auth.uid(), event_id, ARRAY['org_admin', 'event_coordinator']));

-- QR CREDENTIALS (access_staff cannot read hashes directly or modify; validation runs via SECURITY DEFINER RPC)
CREATE POLICY "qr_select_admin_coord" ON public.qr_credentials
  FOR SELECT USING (
    public.has_event_role(auth.uid(), event_id, ARRAY['org_admin', 'event_coordinator'])
  );

-- CHECK-INS
CREATE POLICY "check_ins_select_authorized" ON public.check_ins
  FOR SELECT USING (
    public.has_event_role(auth.uid(), event_id, ARRAY['org_admin', 'event_coordinator', 'access_staff'])
  );

-- AUDIT LOGS
CREATE POLICY "audit_logs_select_admin" ON public.audit_logs
  FOR SELECT USING (
    public.is_superadmin(auth.uid())
    OR (organization_id IS NOT NULL AND public.has_org_role(auth.uid(), organization_id, ARRAY['org_admin']))
  );

-- EMAIL NOTIFICATIONS
CREATE POLICY "email_notif_select_admin_coord" ON public.email_notifications
  FOR SELECT USING (
    public.has_event_role(auth.uid(), event_id, ARRAY['org_admin', 'event_coordinator'])
  );

-- STORAGE BUCKETS (organization-assets, event-assets)
INSERT INTO storage.buckets (id, name, public)
VALUES ('organization-assets', 'organization-assets', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('event-assets', 'event-assets', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "public_read_assets" ON storage.objects
  FOR SELECT USING (bucket_id IN ('organization-assets', 'event-assets'));

CREATE POLICY "auth_upload_assets" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id IN ('organization-assets', 'event-assets')
    AND auth.role() = 'authenticated'
  );

CREATE POLICY "auth_update_assets" ON storage.objects
  FOR UPDATE USING (
    bucket_id IN ('organization-assets', 'event-assets')
    AND auth.role() = 'authenticated'
  );

CREATE POLICY "auth_delete_assets" ON storage.objects
  FOR DELETE USING (
    bucket_id IN ('organization-assets', 'event-assets')
    AND auth.role() = 'authenticated'
  );
