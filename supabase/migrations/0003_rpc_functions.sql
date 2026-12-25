-- 0003_rpc_functions.sql
-- Atomic Transactional PostgreSQL Functions (RPC)

-- 1. Create Organization + Assign Creator as org_admin
CREATE OR REPLACE FUNCTION public.create_organization_with_owner(
  p_name text,
  p_slug text,
  p_tax_id text DEFAULT NULL,
  p_contact_email text DEFAULT NULL,
  p_contact_phone text DEFAULT NULL,
  p_website text DEFAULT NULL
)
RETURNS public.organizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org public.organizations;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida';
  END IF;

  INSERT INTO public.organizations (name, slug, tax_id, contact_email, contact_phone, website)
  VALUES (trim(p_name), lower(trim(p_slug)), p_tax_id, p_contact_email, p_contact_phone, p_website)
  RETURNING * INTO v_org;

  INSERT INTO public.organization_members (organization_id, user_id, role)
  VALUES (v_org.id, v_uid, 'org_admin');

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (v_org.id, v_uid, 'organization.created', 'organization', v_org.id::text, jsonb_build_object('name', v_org.name));

  RETURN v_org;
END;
$$;

-- 2. Create Event with default branding and standard registration fields
CREATE OR REPLACE FUNCTION public.create_event_with_defaults(
  p_organization_id uuid,
  p_name text,
  p_slug text,
  p_description text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_schedule_text text,
  p_location text,
  p_max_capacity integer
)
RETURNS public.events
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events;
  v_org_name text;
  v_org_logo text;
BEGIN
  IF v_uid IS NULL OR NOT public.has_org_role(v_uid, p_organization_id, ARRAY['org_admin']) THEN
    RAISE EXCEPTION 'No autorizado para crear eventos en esta organización';
  END IF;

  SELECT name, logo_url INTO v_org_name, v_org_logo
  FROM public.organizations WHERE id = p_organization_id;

  INSERT INTO public.events (
    organization_id, name, slug, description, starts_at, ends_at,
    schedule_text, location, max_capacity, status, created_by
  )
  VALUES (
    p_organization_id, trim(p_name), lower(trim(p_slug)), p_description, p_starts_at, p_ends_at,
    p_schedule_text, p_location, p_max_capacity, 'draft', v_uid
  )
  RETURNING * INTO v_event;

  INSERT INTO public.event_branding (
    event_id, organizer_display_name, logo_url, welcome_title, welcome_message
  )
  VALUES (
    v_event.id, v_org_name, v_org_logo,
    'Bienvenido a ' || v_event.name,
    'Completa tu inscripción para recibir tu acreditación digital con código QR único.'
  );

  INSERT INTO public.registration_fields (event_id, field_key, label, field_type, is_system, is_enabled, is_required, options, sort_order)
  VALUES
    (v_event.id, 'first_name', 'Nombres', 'text', true, true, true, '[]'::jsonb, 1),
    (v_event.id, 'last_name', 'Apellidos', 'text', true, true, true, '[]'::jsonb, 2),
    (v_event.id, 'document_type', 'Tipo de documento', 'select', true, true, true, '["CC","CE","TI","Pasaporte","NIT"]'::jsonb, 3),
    (v_event.id, 'document_number', 'Número de documento', 'text', true, true, true, '[]'::jsonb, 4),
    (v_event.id, 'email', 'Correo electrónico', 'email', true, true, true, '[]'::jsonb, 5),
    (v_event.id, 'phone', 'Teléfono', 'phone', true, true, false, '[]'::jsonb, 6),
    (v_event.id, 'company', 'Empresa o institución', 'text', true, true, false, '[]'::jsonb, 7),
    (v_event.id, 'job_title', 'Cargo', 'text', true, true, false, '[]'::jsonb, 8),
    (v_event.id, 'city', 'Ciudad', 'text', true, true, false, '[]'::jsonb, 9);

  INSERT INTO public.audit_logs (organization_id, event_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (p_organization_id, v_event.id, v_uid, 'event.created', 'event', v_event.id::text, jsonb_build_object('name', v_event.name));

  RETURN v_event;
END;
$$;

-- 3. Public Event Payload by Slug (Zero PII exposed)
CREATE OR REPLACE FUNCTION public.get_public_event_by_slug(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_event public.events;
  v_branding public.event_branding;
  v_fields jsonb;
  v_confirmed_count integer;
BEGIN
  SELECT * INTO v_event
  FROM public.events
  WHERE slug = lower(trim(p_slug))
    AND status IN ('published', 'active');

  IF v_event.id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_branding FROM public.event_branding WHERE event_id = v_event.id;

  SELECT COALESCE(jsonb_agg(f ORDER BY f.sort_order ASC), '[]'::jsonb)
  INTO v_fields
  FROM public.registration_fields f
  WHERE f.event_id = v_event.id AND f.is_enabled = true;

  SELECT count(*)::integer INTO v_confirmed_count
  FROM public.registrations
  WHERE event_id = v_event.id AND status <> 'cancelled';

  RETURN jsonb_build_object(
    'event', jsonb_build_object(
      'id', v_event.id,
      'organization_id', v_event.organization_id,
      'name', v_event.name,
      'slug', v_event.slug,
      'description', v_event.description,
      'starts_at', v_event.starts_at,
      'ends_at', v_event.ends_at,
      'schedule_text', v_event.schedule_text,
      'location', v_event.location,
      'max_capacity', v_event.max_capacity,
      'status', v_event.status,
      'public_registration_enabled', v_event.public_registration_enabled,
      'require_privacy_consent', v_event.require_privacy_consent,
      'privacy_policy_url', v_event.privacy_policy_url,
      'privacy_notice_text', v_event.privacy_notice_text,
      'confirmed_count', v_confirmed_count,
      'remaining_capacity', GREATEST(v_event.max_capacity - v_confirmed_count, 0)
    ),
    'branding', to_jsonb(v_branding),
    'fields', v_fields
  );
END;
$$;

-- 4. Atomic Attendee Registration + CSPRNG QR Issuance
CREATE OR REPLACE FUNCTION public.register_attendee_for_event(
  p_event_id uuid,
  p_first_name text,
  p_last_name text,
  p_document_type text,
  p_document_number text,
  p_email text,
  p_phone text DEFAULT NULL,
  p_company text DEFAULT NULL,
  p_job_title text DEFAULT NULL,
  p_city text DEFAULT NULL,
  p_custom_answers jsonb DEFAULT '{}'::jsonb,
  p_privacy_accepted boolean DEFAULT false,
  p_source text DEFAULT 'public'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events;
  v_confirmed_count integer;
  v_attendee public.attendees;
  v_registration public.registrations;
  v_raw_token text;
  v_token_hash text;
  v_reg_code text;
  v_doc_num text := upper(trim(p_document_number));
  v_email_clean text := lower(trim(p_email));
BEGIN
  -- Lock event row to serialize capacity check
  SELECT * INTO v_event
  FROM public.events
  WHERE id = p_event_id
  FOR UPDATE;

  IF v_event.id IS NULL THEN
    RAISE EXCEPTION 'Evento no encontrado';
  END IF;

  IF p_source = 'public' THEN
    IF v_event.status NOT IN ('published', 'active') OR NOT v_event.public_registration_enabled THEN
      RAISE EXCEPTION 'El registro público no está habilitado para este evento';
    END IF;
    IF v_event.require_privacy_consent AND NOT p_privacy_accepted THEN
      RAISE EXCEPTION 'Debes aceptar la autorización de tratamiento de datos personales';
    END IF;
  ELSE
    IF v_uid IS NULL OR NOT public.has_event_role(v_uid, p_event_id, ARRAY['org_admin', 'event_coordinator']) THEN
      RAISE EXCEPTION 'No autorizado para registrar asistentes internamente';
    END IF;
  END IF;

  -- Check capacity
  SELECT count(*)::integer INTO v_confirmed_count
  FROM public.registrations
  WHERE event_id = p_event_id AND status <> 'cancelled';

  IF v_confirmed_count >= v_event.max_capacity THEN
    RAISE EXCEPTION 'Capacidad máxima alcanzada para este evento';
  END IF;

  -- Check duplicate email in this event if disallowed
  IF NOT v_event.allow_duplicate_email THEN
    IF EXISTS (
      SELECT 1 FROM public.registrations r
      JOIN public.attendees a ON a.id = r.attendee_id
      WHERE r.event_id = p_event_id
        AND r.status <> 'cancelled'
        AND lower(a.email) = v_email_clean
    ) THEN
      RAISE EXCEPTION 'Ya existe una inscripción registrada con este correo electrónico';
    END IF;
  END IF;

  -- Upsert attendee within organization
  INSERT INTO public.attendees (
    organization_id, first_name, last_name, document_type, document_number,
    email, phone, company, job_title, city, privacy_consent_at
  )
  VALUES (
    v_event.organization_id, trim(p_first_name), trim(p_last_name),
    COALESCE(NULLIF(trim(p_document_type), ''), 'CC'), v_doc_num,
    v_email_clean, p_phone, p_company, p_job_title, p_city,
    CASE WHEN p_privacy_accepted THEN now() ELSE NULL END
  )
  ON CONFLICT (organization_id, document_type, document_number)
  DO UPDATE SET
    first_name = EXCLUDED.first_name,
    last_name = EXCLUDED.last_name,
    email = EXCLUDED.email,
    phone = COALESCE(EXCLUDED.phone, public.attendees.phone),
    company = COALESCE(EXCLUDED.company, public.attendees.company),
    job_title = COALESCE(EXCLUDED.job_title, public.attendees.job_title),
    city = COALESCE(EXCLUDED.city, public.attendees.city),
    privacy_consent_at = COALESCE(public.attendees.privacy_consent_at, EXCLUDED.privacy_consent_at)
  RETURNING * INTO v_attendee;

  -- Check duplicate registration for this event
  IF NOT v_event.allow_duplicate_document THEN
    IF EXISTS (
      SELECT 1 FROM public.registrations
      WHERE event_id = p_event_id AND attendee_id = v_attendee.id AND status <> 'cancelled'
    ) THEN
      RAISE EXCEPTION 'Este número de documento ya se encuentra inscrito en el evento';
    END IF;
  END IF;

  v_reg_code := 'REG-' || to_char(now(), 'YYMM') || '-' || upper(substring(encode(gen_random_bytes(4), 'hex') from 1 for 6));

  INSERT INTO public.registrations (
    organization_id, event_id, attendee_id, registration_code, status, source, custom_answers
  )
  VALUES (
    v_event.organization_id, p_event_id, v_attendee.id, v_reg_code, 'confirmed', p_source, COALESCE(p_custom_answers, '{}'::jsonb)
  )
  ON CONFLICT (event_id, attendee_id)
  DO UPDATE SET
    status = 'confirmed',
    source = EXCLUDED.source,
    custom_answers = EXCLUDED.custom_answers,
    updated_at = now()
  RETURNING * INTO v_registration;

  -- Revoke any previous QR credentials for this registration
  UPDATE public.qr_credentials
  SET status = 'revoked', revoked_at = now()
  WHERE registration_id = v_registration.id AND status = 'active';

  -- Generate CSPRNG 256-bit token (never stored in plaintext)
  v_raw_token := encode(gen_random_bytes(32), 'hex');
  v_token_hash := encode(digest(v_raw_token, 'sha256'), 'hex');

  INSERT INTO public.qr_credentials (
    organization_id, event_id, registration_id, token_hash, token_hint, status
  )
  VALUES (
    v_event.organization_id, p_event_id, v_registration.id, v_token_hash, right(v_raw_token, 6), 'active'
  );

  RETURN jsonb_build_object(
    'registration_id', v_registration.id,
    'registration_code', v_registration.registration_code,
    'qr_token', v_raw_token,
    'attendee', jsonb_build_object(
      'first_name', v_attendee.first_name,
      'last_name', v_attendee.last_name,
      'document_type', v_attendee.document_type,
      'document_number', v_attendee.document_number,
      'email', v_attendee.email,
      'company', v_attendee.company
    ),
    'created_at', v_registration.created_at
  );
END;
$$;

-- 5. Atomic QR Validation & Check-In
CREATE OR REPLACE FUNCTION public.validate_and_checkin_qr(
  p_event_id uuid,
  p_raw_token text,
  p_device_info text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_token_hash text;
  v_qr public.qr_credentials;
  v_reg public.registrations;
  v_att public.attendees;
  v_first_checkin timestamptz;
BEGIN
  IF v_uid IS NULL OR NOT public.has_event_role(v_uid, p_event_id, ARRAY['org_admin', 'event_coordinator', 'access_staff']) THEN
    RAISE EXCEPTION 'No autorizado para validar ingresos en este evento';
  END IF;

  IF p_raw_token IS NULL OR length(trim(p_raw_token)) < 16 THEN
    INSERT INTO public.check_ins (organization_id, event_id, scanned_by, method, result, reason, device_info)
    SELECT organization_id, id, v_uid, 'qr_scan', 'red', 'Código QR con formato inválido', p_device_info
    FROM public.events WHERE id = p_event_id;

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'INVALID_FORMAT',
      'message', 'Código QR inválido o alterado'
    );
  END IF;

  v_token_hash := encode(digest(trim(p_raw_token), 'sha256'), 'hex');

  -- Lock credential row atomically
  SELECT * INTO v_qr
  FROM public.qr_credentials
  WHERE token_hash = v_token_hash
  FOR UPDATE;

  IF v_qr.id IS NULL OR v_qr.event_id <> p_event_id THEN
    INSERT INTO public.check_ins (organization_id, event_id, scanned_by, method, result, reason, device_info)
    SELECT organization_id, id, v_uid, 'qr_scan', 'red', 'Código QR inexistente o pertenece a otro evento', p_device_info
    FROM public.events WHERE id = p_event_id;

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'NOT_FOUND',
      'message', 'Código QR inválido o no corresponde a este evento'
    );
  END IF;

  SELECT * INTO v_reg FROM public.registrations WHERE id = v_qr.registration_id FOR UPDATE;
  SELECT * INTO v_att FROM public.attendees WHERE id = v_reg.attendee_id;

  IF v_qr.status = 'revoked' THEN
    INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info)
    VALUES (v_qr.organization_id, p_event_id, v_reg.id, v_qr.id, v_uid, 'qr_scan', 'red', 'Código QR revocado o reemplazado', p_device_info);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'REVOKED',
      'message', 'Código QR revocado. Solicite la nueva acreditación.',
      'attendee', jsonb_build_object('full_name', v_att.first_name || ' ' || v_att.last_name, 'document_number', v_att.document_number, 'company', v_att.company)
    );
  END IF;

  IF v_reg.status = 'cancelled' THEN
    INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info)
    VALUES (v_qr.organization_id, p_event_id, v_reg.id, v_qr.id, v_uid, 'qr_scan', 'red', 'Inscripción cancelada', p_device_info);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'CANCELLED',
      'message', 'Inscripción cancelada',
      'attendee', jsonb_build_object('full_name', v_att.first_name || ' ' || v_att.last_name, 'document_number', v_att.document_number, 'company', v_att.company)
    );
  END IF;

  -- Already checked in check
  IF v_qr.status = 'used' OR v_reg.checked_in_at IS NOT NULL THEN
    SELECT COALESCE(v_reg.checked_in_at, min(created_at)) INTO v_first_checkin
    FROM public.check_ins
    WHERE registration_id = v_reg.id AND result = 'green';

    INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info)
    VALUES (v_qr.organization_id, p_event_id, v_reg.id, v_qr.id, v_uid, 'qr_scan', 'red', 'ESTE ASISTENTE YA FUE REGISTRADO', p_device_info);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'ALREADY_USED',
      'message', 'ESTE ASISTENTE YA FUE REGISTRADO',
      'first_checkin_at', v_first_checkin,
      'attendee', jsonb_build_object(
        'full_name', v_att.first_name || ' ' || v_att.last_name,
        'document_number', v_att.document_number,
        'company', v_att.company,
        'registration_code', v_reg.registration_code
      )
    );
  END IF;

  IF v_reg.status = 'pending_review' THEN
    INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info)
    VALUES (v_qr.organization_id, p_event_id, v_reg.id, v_qr.id, v_uid, 'qr_scan', 'yellow', 'Requiere revisión administrativa', p_device_info);

    RETURN jsonb_build_object(
      'status', 'yellow',
      'code', 'PENDING_REVIEW',
      'message', 'Código válido, pero requiere revisión administrativa',
      'attendee', jsonb_build_object(
        'full_name', v_att.first_name || ' ' || v_att.last_name,
        'document_number', v_att.document_number,
        'company', v_att.company,
        'registration_code', v_reg.registration_code
      )
    );
  END IF;

  -- Valid first entry -> GREEN
  UPDATE public.qr_credentials SET status = 'used', used_at = now() WHERE id = v_qr.id;
  UPDATE public.registrations SET checked_in_at = now() WHERE id = v_reg.id;

  INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info)
  VALUES (v_qr.organization_id, p_event_id, v_reg.id, v_qr.id, v_uid, 'qr_scan', 'green', 'Acceso autorizado', p_device_info);

  RETURN jsonb_build_object(
    'status', 'green',
    'code', 'AUTHORIZED',
    'message', 'Acceso autorizado. Asistente registrado correctamente.',
    'checked_in_at', now(),
    'attendee', jsonb_build_object(
      'full_name', v_att.first_name || ' ' || v_att.last_name,
      'document_number', v_att.document_number,
      'company', v_att.company,
      'registration_code', v_reg.registration_code
    )
  );
END;
$$;

-- 6. Atomic Manual Check-In (by registration_id)
CREATE OR REPLACE FUNCTION public.manual_checkin_registration(
  p_event_id uuid,
  p_registration_id uuid,
  p_device_info text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_reg public.registrations;
  v_att public.attendees;
  v_first_checkin timestamptz;
BEGIN
  IF v_uid IS NULL OR NOT public.has_event_role(v_uid, p_event_id, ARRAY['org_admin', 'event_coordinator', 'access_staff']) THEN
    RAISE EXCEPTION 'No autorizado para registrar ingresos en este evento';
  END IF;

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = p_registration_id AND event_id = p_event_id
  FOR UPDATE;

  IF v_reg.id IS NULL THEN
    RETURN jsonb_build_object('status', 'red', 'code', 'NOT_FOUND', 'message', 'Inscripción no encontrada en este evento');
  END IF;

  SELECT * INTO v_att FROM public.attendees WHERE id = v_reg.attendee_id;

  IF v_reg.status = 'cancelled' THEN
    INSERT INTO public.check_ins (organization_id, event_id, registration_id, scanned_by, method, result, reason, device_info)
    VALUES (v_reg.organization_id, p_event_id, v_reg.id, v_uid, 'manual_lookup', 'red', 'Inscripción cancelada', p_device_info);
    RETURN jsonb_build_object('status', 'red', 'code', 'CANCELLED', 'message', 'Inscripción cancelada');
  END IF;

  IF v_reg.checked_in_at IS NOT NULL THEN
    SELECT COALESCE(v_reg.checked_in_at, min(created_at)) INTO v_first_checkin
    FROM public.check_ins WHERE registration_id = v_reg.id AND result = 'green';

    INSERT INTO public.check_ins (organization_id, event_id, registration_id, scanned_by, method, result, reason, device_info)
    VALUES (v_reg.organization_id, p_event_id, v_reg.id, v_uid, 'manual_lookup', 'red', 'ESTE ASISTENTE YA FUE REGISTRADO', p_device_info);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'ALREADY_USED',
      'message', 'ESTE ASISTENTE YA FUE REGISTRADO',
      'first_checkin_at', v_first_checkin,
      'attendee', jsonb_build_object('full_name', v_att.first_name || ' ' || v_att.last_name, 'document_number', v_att.document_number, 'company', v_att.company, 'registration_code', v_reg.registration_code)
    );
  END IF;

  UPDATE public.qr_credentials SET status = 'used', used_at = now() WHERE registration_id = v_reg.id AND status = 'active';
  UPDATE public.registrations SET checked_in_at = now() WHERE id = v_reg.id;

  INSERT INTO public.check_ins (organization_id, event_id, registration_id, scanned_by, method, result, reason, device_info)
  VALUES (v_reg.organization_id, p_event_id, v_reg.id, v_uid, 'manual_lookup', 'green', 'Acceso manual autorizado', p_device_info);

  RETURN jsonb_build_object(
    'status', 'green',
    'code', 'AUTHORIZED',
    'message', 'Acceso autorizado. Asistente registrado correctamente.',
    'checked_in_at', now(),
    'attendee', jsonb_build_object('full_name', v_att.first_name || ' ' || v_att.last_name, 'document_number', v_att.document_number, 'company', v_att.company, 'registration_code', v_reg.registration_code)
  );
END;
$$;

-- 7. Regenerate QR Credential (Revokes previous, issues new)
CREATE OR REPLACE FUNCTION public.regenerate_qr_credential(p_registration_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_reg public.registrations;
  v_raw_token text;
  v_token_hash text;
BEGIN
  SELECT * INTO v_reg FROM public.registrations WHERE id = p_registration_id;
  IF v_reg.id IS NULL THEN
    RAISE EXCEPTION 'Inscripción no encontrada';
  END IF;

  IF v_uid IS NULL OR NOT public.has_event_role(v_uid, v_reg.event_id, ARRAY['org_admin', 'event_coordinator']) THEN
    RAISE EXCEPTION 'No autorizado para regenerar códigos QR';
  END IF;

  UPDATE public.qr_credentials
  SET status = 'revoked', revoked_at = now()
  WHERE registration_id = v_reg.id AND status IN ('active', 'used');

  UPDATE public.registrations SET checked_in_at = NULL WHERE id = v_reg.id;

  v_raw_token := encode(gen_random_bytes(32), 'hex');
  v_token_hash := encode(digest(v_raw_token, 'sha256'), 'hex');

  INSERT INTO public.qr_credentials (organization_id, event_id, registration_id, token_hash, token_hint, status)
  VALUES (v_reg.organization_id, v_reg.event_id, v_reg.id, v_token_hash, right(v_raw_token, 6), 'active');

  INSERT INTO public.audit_logs (organization_id, event_id, actor_id, action, entity_type, entity_id)
  VALUES (v_reg.organization_id, v_reg.event_id, v_uid, 'qr.regenerated', 'registration', v_reg.id::text);

  RETURN jsonb_build_object('registration_id', v_reg.id, 'qr_token', v_raw_token);
END;
$$;

-- 8. Real-Time Dashboard Stats RPC
CREATE OR REPLACE FUNCTION public.get_event_dashboard_stats(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events;
  v_total_confirmed integer;
  v_checked_in integer;
  v_cancelled integer;
  v_reg_by_day jsonb;
  v_checkins_by_hour jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.has_event_role(v_uid, p_event_id, ARRAY['org_admin', 'event_coordinator', 'access_staff']) THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;

  SELECT
    count(*) FILTER (WHERE status <> 'cancelled')::integer,
    count(*) FILTER (WHERE status <> 'cancelled' AND checked_in_at IS NOT NULL)::integer,
    count(*) FILTER (WHERE status = 'cancelled')::integer
  INTO v_total_confirmed, v_checked_in, v_cancelled
  FROM public.registrations
  WHERE event_id = p_event_id;

  SELECT COALESCE(jsonb_agg(t ORDER BY t.day), '[]'::jsonb)
  INTO v_reg_by_day
  FROM (
    SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, count(*)::integer AS count
    FROM public.registrations
    WHERE event_id = p_event_id AND status <> 'cancelled'
    GROUP BY 1
  ) t;

  SELECT COALESCE(jsonb_agg(t ORDER BY t.hour), '[]'::jsonb)
  INTO v_checkins_by_hour
  FROM (
    SELECT to_char(created_at AT TIME ZONE 'UTC', 'HH24:00') AS hour, count(*)::integer AS count
    FROM public.check_ins
    WHERE event_id = p_event_id AND result = 'green'
    GROUP BY 1
  ) t;

  RETURN jsonb_build_object(
    'max_capacity', v_event.max_capacity,
    'total_confirmed', v_total_confirmed,
    'checked_in', v_checked_in,
    'pending', GREATEST(v_total_confirmed - v_checked_in, 0),
    'cancelled', v_cancelled,
    'attendance_rate', CASE WHEN v_total_confirmed > 0 THEN round((v_checked_in::numeric / v_total_confirmed::numeric) * 100, 1) ELSE 0 END,
    'registrations_by_day', v_reg_by_day,
    'checkins_by_hour', v_checkins_by_hour
  );
END;
$$;

NOTIFY pgrst, 'reload schema';

-- Explicit execute grants for PostgREST / Supabase API
GRANT EXECUTE ON FUNCTION public.create_organization_with_owner(text, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_event_with_defaults(uuid, text, text, text, timestamptz, timestamptz, text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_event_by_slug(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_attendee_for_event(uuid, text, text, text, text, text, text, text, text, text, jsonb, boolean, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validate_and_checkin_qr(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.manual_checkin_registration(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.regenerate_qr_credential(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_event_dashboard_stats(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- 9. Add or Update Organization Member by Email (org_admin only)
CREATE OR REPLACE FUNCTION public.add_organization_member_by_email(
  p_organization_id uuid,
  p_email text,
  p_role text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_target_user public.profiles;
BEGIN
  IF v_uid IS NULL OR NOT public.has_org_role(v_uid, p_organization_id, ARRAY['org_admin']) THEN
    RAISE EXCEPTION 'Solo el administrador de la organización puede agregar miembros';
  END IF;

  IF p_role NOT IN ('org_admin', 'event_coordinator', 'access_staff') THEN
    RAISE EXCEPTION 'Rol inválido';
  END IF;

  SELECT * INTO v_target_user
  FROM public.profiles
  WHERE lower(email) = lower(trim(p_email))
  LIMIT 1;

  IF v_target_user.id IS NULL THEN
    RAISE EXCEPTION 'No existe una cuenta registrada con el correo %. Pide al usuario que cree su cuenta primero.', trim(p_email);
  END IF;

  INSERT INTO public.organization_members (organization_id, user_id, role)
  VALUES (p_organization_id, v_target_user.id, p_role)
  ON CONFLICT (organization_id, user_id)
  DO UPDATE SET role = EXCLUDED.role;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_organization_id,
    v_uid,
    'member_assigned',
    'organization_members',
    v_target_user.id,
    jsonb_build_object('email', v_target_user.email, 'role', p_role)
  );

  RETURN jsonb_build_object(
    'user_id', v_target_user.id,
    'email', v_target_user.email,
    'full_name', v_target_user.full_name,
    'role', p_role
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.add_organization_member_by_email(uuid, text, text) TO authenticated;
NOTIFY pgrst, 'reload schema';

-- 10. List Published/Active Events for Public Home Page (anon + authenticated)
CREATE OR REPLACE FUNCTION public.get_public_events()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_list jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(item ORDER BY item.starts_at ASC), '[]'::jsonb)
  INTO v_list
  FROM (
    SELECT
      e.id,
      e.name,
      e.slug,
      e.description,
      e.starts_at,
      e.ends_at,
      e.schedule_text,
      e.location,
      e.max_capacity,
      GREATEST(
        e.max_capacity - (
          SELECT count(*)::integer
          FROM public.registrations r
          WHERE r.event_id = e.id AND r.status <> 'cancelled'
        ),
        0
      ) AS remaining_capacity,
      e.public_registration_enabled,
      b.organizer_display_name,
      b.logo_url,
      b.cover_image_url,
      b.primary_color,
      b.secondary_color
    FROM public.events e
    LEFT JOIN public.event_branding b ON b.event_id = e.id
    WHERE e.status IN ('published', 'active')
      AND e.public_registration_enabled = true
  ) item;

  RETURN v_list;
END;
$$;

-- 11. Public Lookup for Confirmed Attendee Diploma / Carnet (requires registration_code + document_number)
CREATE OR REPLACE FUNCTION public.get_confirmed_attendee_pass(
  p_registration_code text,
  p_document_number text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_reg public.registrations;
  v_att public.attendees;
  v_event public.events;
  v_branding public.event_branding;
BEGIN
  SELECT r.* INTO v_reg
  FROM public.registrations r
  JOIN public.attendees a ON a.id = r.attendee_id
  WHERE upper(trim(r.registration_code)) = upper(trim(p_registration_code))
    AND trim(a.document_number) = trim(p_document_number)
    AND r.status <> 'cancelled'
  LIMIT 1;

  IF v_reg.id IS NULL THEN
    RETURN jsonb_build_object('found', false, 'message', 'No se encontró una inscripción válida con ese código y documento.');
  END IF;

  SELECT * INTO v_att FROM public.attendees WHERE id = v_reg.attendee_id;
  SELECT * INTO v_event FROM public.events WHERE id = v_reg.event_id;
  SELECT * INTO v_branding FROM public.event_branding WHERE event_id = v_reg.event_id;

  RETURN jsonb_build_object(
    'found', true,
    'checked_in', v_reg.checked_in_at IS NOT NULL,
    'checked_in_at', v_reg.checked_in_at,
    'registration_code', v_reg.registration_code,
    'attendee', jsonb_build_object(
      'first_name', v_att.first_name,
      'last_name', v_att.last_name,
      'document_type', v_att.document_type,
      'document_number', v_att.document_number,
      'company', v_att.company,
      'job_title', v_att.job_title
    ),
    'event', jsonb_build_object(
      'name', v_event.name,
      'starts_at', v_event.starts_at,
      'location', v_event.location,
      'certificate_enabled', v_event.certificate_enabled,
      'certificate_signer_name', v_event.certificate_signer_name,
      'certificate_signer_title', v_event.certificate_signer_title
    ),
    'branding', jsonb_build_object(
      'organizer_display_name', v_branding.organizer_display_name,
      'primary_color', COALESCE(v_branding.primary_color, '#0B2D5B'),
      'secondary_color', COALESCE(v_branding.secondary_color, '#0077C8')
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_events() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_confirmed_attendee_pass(text, text) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
