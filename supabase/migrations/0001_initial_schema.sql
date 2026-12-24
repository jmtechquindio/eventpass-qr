-- 0001_initial_schema.sql
-- EventPass QR: Multi-tenant Event Registration & QR Access Control Schema

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Helper trigger function for updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. ORGANIZATIONS (Tenants)
CREATE TABLE public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  tax_id text,
  logo_url text,
  contact_email text,
  contact_phone text,
  website text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. PROFILES (Linked to auth.users)
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL,
  phone text,
  avatar_url text,
  is_superadmin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Automatically create profile when a new user signs up in Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', split_part(COALESCE(NEW.email, 'Usuario'), '@', 1))
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. ORGANIZATION MEMBERS
CREATE TABLE public.organization_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('org_admin', 'event_coordinator', 'access_staff')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id)
);

CREATE INDEX idx_org_members_user ON public.organization_members(user_id);
CREATE INDEX idx_org_members_org ON public.organization_members(organization_id);

CREATE TRIGGER trg_org_members_updated_at
  BEFORE UPDATE ON public.organization_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. EVENTS
CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  schedule_text text,
  location text,
  max_capacity integer NOT NULL CHECK (max_capacity > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'active', 'finished', 'cancelled')),
  public_registration_enabled boolean NOT NULL DEFAULT true,
  allow_duplicate_document boolean NOT NULL DEFAULT false,
  allow_duplicate_email boolean NOT NULL DEFAULT false,
  require_privacy_consent boolean NOT NULL DEFAULT true,
  privacy_policy_url text,
  privacy_notice_text text DEFAULT 'Autorizo de manera previa, expresa e informada el tratamiento de mis datos personales para la gestión de inscripción, acreditación y control de acceso a este evento, conforme a la Ley 1581 de 2012.',
  certificate_enabled boolean NOT NULL DEFAULT false,
  certificate_min_checkins integer NOT NULL DEFAULT 1,
  certificate_signer_name text,
  certificate_signer_title text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_events_dates CHECK (ends_at >= starts_at)
);

CREATE INDEX idx_events_org ON public.events(organization_id);
CREATE INDEX idx_events_status ON public.events(status);

CREATE TRIGGER trg_events_updated_at
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. EVENT STAFF
CREATE TABLE public.event_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('event_coordinator', 'access_staff')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);

CREATE INDEX idx_event_staff_user ON public.event_staff(user_id);

-- 6. EVENT BRANDING
CREATE TABLE public.event_branding (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL UNIQUE REFERENCES public.events(id) ON DELETE CASCADE,
  organizer_display_name text,
  logo_url text,
  cover_image_url text,
  primary_color text NOT NULL DEFAULT '#0F172A',
  secondary_color text NOT NULL DEFAULT '#2563EB',
  background_color text NOT NULL DEFAULT '#F8FAFC',
  welcome_title text,
  welcome_message text,
  access_instructions text DEFAULT 'Presenta este código QR en el punto de registro el día del evento junto con tu documento de identidad.',
  show_platform_brand boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_event_branding_updated_at
  BEFORE UPDATE ON public.event_branding
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. REGISTRATION FIELDS
CREATE TABLE public.registration_fields (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  field_key text NOT NULL,
  label text NOT NULL,
  field_type text NOT NULL CHECK (field_type IN ('text', 'email', 'phone', 'number', 'select', 'textarea', 'checkbox')),
  is_system boolean NOT NULL DEFAULT false,
  is_enabled boolean NOT NULL DEFAULT true,
  is_required boolean NOT NULL DEFAULT false,
  options jsonb DEFAULT '[]'::jsonb,
  placeholder text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, field_key)
);

CREATE INDEX idx_reg_fields_event ON public.registration_fields(event_id, sort_order);

CREATE TRIGGER trg_registration_fields_updated_at
  BEFORE UPDATE ON public.registration_fields
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. ATTENDEES (Personal data separated from access logs)
CREATE TABLE public.attendees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  first_name text NOT NULL,
  last_name text NOT NULL,
  document_type text NOT NULL DEFAULT 'CC',
  document_number text NOT NULL,
  email text NOT NULL,
  phone text,
  company text,
  job_title text,
  city text,
  privacy_consent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, document_type, document_number)
);

CREATE INDEX idx_attendees_org ON public.attendees(organization_id);
CREATE INDEX idx_attendees_email ON public.attendees(organization_id, lower(email));
CREATE INDEX idx_attendees_doc ON public.attendees(organization_id, document_number);

CREATE TRIGGER trg_attendees_updated_at
  BEFORE UPDATE ON public.attendees
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. REGISTRATIONS
CREATE TABLE public.registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  attendee_id uuid NOT NULL REFERENCES public.attendees(id) ON DELETE CASCADE,
  registration_code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'pending_review', 'cancelled')),
  source text NOT NULL DEFAULT 'public' CHECK (source IN ('public', 'admin', 'import')),
  custom_answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  checked_in_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, attendee_id)
);

CREATE INDEX idx_registrations_event ON public.registrations(event_id, status);
CREATE INDEX idx_registrations_org ON public.registrations(organization_id);

CREATE TRIGGER trg_registrations_updated_at
  BEFORE UPDATE ON public.registrations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 10. QR CREDENTIALS (Never store plaintext token)
CREATE TABLE public.qr_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  registration_id uuid NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  token_hint text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'used', 'revoked')),
  issued_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_qr_registration ON public.qr_credentials(registration_id, status);
CREATE INDEX idx_qr_event ON public.qr_credentials(event_id);

CREATE TRIGGER trg_qr_credentials_updated_at
  BEFORE UPDATE ON public.qr_credentials
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 11. CHECK-INS (Atomic access log with partial unique index for valid entries)
CREATE TABLE public.check_ins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  registration_id uuid REFERENCES public.registrations(id) ON DELETE SET NULL,
  qr_credential_id uuid REFERENCES public.qr_credentials(id) ON DELETE SET NULL,
  scanned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  method text NOT NULL CHECK (method IN ('qr_scan', 'manual_lookup')),
  result text NOT NULL CHECK (result IN ('green', 'yellow', 'red')),
  reason text NOT NULL,
  device_info text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- CRITICAL RULE: Only ONE green check-in per registration is ever allowed at DB level
CREATE UNIQUE INDEX idx_check_ins_one_valid_per_registration
  ON public.check_ins(registration_id)
  WHERE result = 'green' AND registration_id IS NOT NULL;

CREATE INDEX idx_check_ins_event_created ON public.check_ins(event_id, created_at DESC);

-- 12. AUDIT LOGS
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_org_created ON public.audit_logs(organization_id, created_at DESC);
CREATE INDEX idx_audit_event_created ON public.audit_logs(event_id, created_at DESC);

-- 13. EMAIL NOTIFICATIONS
CREATE TABLE public.email_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  registration_id uuid REFERENCES public.registrations(id) ON DELETE SET NULL,
  recipient_email text NOT NULL,
  template_type text NOT NULL CHECK (template_type IN ('confirmation', 'accreditation_resend', 'event_update')),
  status text NOT NULL CHECK (status IN ('queued', 'sent', 'failed', 'provider_not_configured')),
  error_message text,
  provider_message_id text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_email_notif_event ON public.email_notifications(event_id, created_at DESC);
