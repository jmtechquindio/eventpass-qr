-- 0004_attendee_categories.sql
-- Adds configurable attendee categories (General, VIP, Ponente, Prensa) to events, registrations, RPCs, and stats.

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS available_categories jsonb NOT NULL DEFAULT '["General", "VIP", "Ponente", "Prensa"]'::jsonb;

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'General';

CREATE INDEX IF NOT EXISTS idx_registrations_category ON public.registrations(event_id, category);

-- Update get_public_event_by_slug to include available_categories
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
  v_confirmed integer;
BEGIN
  SELECT * INTO v_event
  FROM public.events
  WHERE slug = lower(trim(p_slug))
    AND status IN ('published', 'active')
  LIMIT 1;

  IF v_event.id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_branding FROM public.event_branding WHERE event_id = v_event.id;

  SELECT COALESCE(jsonb_agg(f ORDER BY f.sort_order), '[]'::jsonb)
  INTO v_fields
  FROM public.registration_fields f
  WHERE f.event_id = v_event.id AND f.is_enabled = true;

  SELECT count(*)::integer INTO v_confirmed
  FROM public.registrations
  WHERE event_id = v_event.id AND status <> 'cancelled';

  RETURN jsonb_build_object(
    'event', jsonb_build_object(
      'id', v_event.id,
      'name', v_event.name,
      'slug', v_event.slug,
      'description', v_event.description,
      'starts_at', v_event.starts_at,
      'ends_at', v_event.ends_at,
      'schedule_text', v_event.schedule_text,
      'location', v_event.location,
      'max_capacity', v_event.max_capacity,
      'remaining_capacity', GREATEST(v_event.max_capacity - v_confirmed, 0),
      'public_registration_enabled', v_event.public_registration_enabled,
      'require_privacy_consent', v_event.require_privacy_consent,
      'privacy_policy_url', v_event.privacy_policy_url,
      'privacy_notice_text', v_event.privacy_notice_text,
      'available_categories', COALESCE(v_event.available_categories, '["General", "VIP", "Ponente", "Prensa"]'::jsonb)
    ),
    'branding', to_jsonb(v_branding),
    'fields', v_fields
  );
END;
$$;

-- Update register_attendee_for_event to accept optional p_category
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
  p_source text DEFAULT 'public',
  p_category text DEFAULT 'General'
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
  v_category text := COALESCE(NULLIF(trim(p_category), ''), 'General');
BEGIN
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF v_event.id IS NULL THEN
    RAISE EXCEPTION 'Evento no encontrado';
  END IF;

  IF p_source = 'public' THEN
    IF v_event.status NOT IN ('published', 'active') OR NOT v_event.public_registration_enabled THEN
      RAISE EXCEPTION 'El registro público no está habilitado para este evento';
    END IF;
    IF v_event.require_privacy_consent AND NOT p_privacy_accepted THEN
      RAISE EXCEPTION 'Debe aceptar la autorización de tratamiento de datos personales';
    END IF;
  ELSE
    IF v_uid IS NULL OR NOT public.has_event_role(v_uid, p_event_id, ARRAY['org_admin', 'event_coordinator']) THEN
      RAISE EXCEPTION 'No autorizado para registrar asistentes manualmente';
    END IF;
  END IF;

  SELECT count(*)::integer INTO v_confirmed_count
  FROM public.registrations
  WHERE event_id = p_event_id AND status <> 'cancelled';

  IF v_confirmed_count >= v_event.max_capacity THEN
    RAISE EXCEPTION 'Capacidad máxima alcanzada para este evento';
  END IF;

  IF NOT v_event.allow_duplicate_document THEN
    IF EXISTS (
      SELECT 1
      FROM public.registrations r
      JOIN public.attendees a ON a.id = r.attendee_id
      WHERE r.event_id = p_event_id
        AND r.status <> 'cancelled'
        AND a.document_number = trim(p_document_number)
    ) THEN
      RAISE EXCEPTION 'Ya existe una inscripción activa con este número de documento en el evento';
    END IF;
  END IF;

  IF NOT v_event.allow_duplicate_email THEN
    IF EXISTS (
      SELECT 1
      FROM public.registrations r
      JOIN public.attendees a ON a.id = r.attendee_id
      WHERE r.event_id = p_event_id
        AND r.status <> 'cancelled'
        AND lower(a.email) = lower(trim(p_email))
    ) THEN
      RAISE EXCEPTION 'Ya existe una inscripción activa con este correo electrónico en el evento';
    END IF;
  END IF;

  INSERT INTO public.attendees (
    organization_id, first_name, last_name, document_type, document_number,
    email, phone, company, job_title, city, privacy_consent_at
  )
  VALUES (
    v_event.organization_id,
    trim(p_first_name),
    trim(p_last_name),
    trim(p_document_type),
    trim(p_document_number),
    lower(trim(p_email)),
    p_phone,
    p_company,
    p_job_title,
    p_city,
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

  v_reg_code := 'REG-' || to_char(now(), 'YYMM') || '-' || upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6));

  INSERT INTO public.registrations (
    organization_id, event_id, attendee_id, registration_code, status, source, custom_answers, category
  )
  VALUES (
    v_event.organization_id, p_event_id, v_attendee.id, v_reg_code, 'confirmed', p_source, COALESCE(p_custom_answers, '{}'::jsonb), v_category
  )
  RETURNING * INTO v_registration;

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
    'category', v_registration.category,
    'qr_token', v_raw_token,
    'attendee', jsonb_build_object(
      'first_name', v_attendee.first_name,
      'last_name', v_attendee.last_name,
      'document_type', v_attendee.document_type,
      'document_number', v_attendee.document_number,
      'email', v_attendee.email,
      'company', v_attendee.company
    )
  );
END;
$$;

-- Update validate_and_checkin_qr to include category in response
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
  v_cred public.qr_credentials;
  v_reg public.registrations;
  v_att public.attendees;
  v_event public.events;
  v_first_checkin timestamptz;
BEGIN
  IF v_uid IS NULL OR NOT public.has_event_role(v_uid, p_event_id, ARRAY['org_admin', 'event_coordinator', 'access_staff']) THEN
    RAISE EXCEPTION 'No autorizado para validar ingresos en este evento';
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF v_event.id IS NULL THEN
    RETURN jsonb_build_object('status', 'red', 'code', 'EVENT_NOT_FOUND', 'message', 'Evento no encontrado');
  END IF;

  v_token_hash := encode(digest(trim(p_raw_token), 'sha256'), 'hex');

  SELECT * INTO v_cred
  FROM public.qr_credentials
  WHERE token_hash = v_token_hash AND event_id = p_event_id
  FOR UPDATE;

  IF v_cred.id IS NULL THEN
    INSERT INTO public.check_ins (organization_id, event_id, scanned_by, method, result, reason, device_info)
    VALUES (v_event.organization_id, p_event_id, v_uid, 'qr_camera', 'red', 'Código QR inválido o no corresponde a este evento', p_device_info);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'INVALID_QR',
      'message', 'Código QR inválido o no corresponde a este evento'
    );
  END IF;

  SELECT * INTO v_reg FROM public.registrations WHERE id = v_cred.registration_id FOR UPDATE;
  SELECT * INTO v_att FROM public.attendees WHERE id = v_reg.attendee_id;

  IF v_cred.status = 'revoked' THEN
    INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info)
    VALUES (v_event.organization_id, p_event_id, v_reg.id, v_cred.id, v_uid, 'qr_camera', 'red', 'Código QR revocado o reemplazado', p_device_info);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'REVOKED_QR',
      'message', 'Código QR inválido o reemplazado por uno nuevo'
    );
  END IF;

  IF v_reg.status = 'cancelled' THEN
    INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info)
    VALUES (v_event.organization_id, p_event_id, v_reg.id, v_cred.id, v_uid, 'qr_camera', 'red', 'Inscripción cancelada', p_device_info);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'CANCELLED',
      'message', 'Inscripción cancelada'
    );
  END IF;

  IF v_cred.status = 'used' OR v_reg.checked_in_at IS NOT NULL THEN
    SELECT COALESCE(v_reg.checked_in_at, min(created_at)) INTO v_first_checkin
    FROM public.check_ins
    WHERE registration_id = v_reg.id AND result = 'green';

    INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info)
    VALUES (v_event.organization_id, p_event_id, v_reg.id, v_cred.id, v_uid, 'qr_camera', 'red', 'ESTE ASISTENTE YA FUE REGISTRADO', p_device_info);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'ALREADY_USED',
      'message', 'ESTE ASISTENTE YA FUE REGISTRADO',
      'first_checkin_at', v_first_checkin,
      'attendee', jsonb_build_object(
        'full_name', v_att.first_name || ' ' || v_att.last_name,
        'document', v_att.document_type || ' ' || v_att.document_number,
        'company', v_att.company,
        'registration_code', v_reg.registration_code,
        'category', v_reg.category
      )
    );
  END IF;

  IF v_reg.status = 'pending_review' THEN
    INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info)
    VALUES (v_event.organization_id, p_event_id, v_reg.id, v_cred.id, v_uid, 'qr_camera', 'yellow', 'Requiere revisión administrativa', p_device_info);

    RETURN jsonb_build_object(
      'status', 'yellow',
      'code', 'REVIEW_REQUIRED',
      'message', 'Código válido, pero requiere revisión administrativa',
      'attendee', jsonb_build_object(
        'full_name', v_att.first_name || ' ' || v_att.last_name,
        'document', v_att.document_type || ' ' || v_att.document_number,
        'company', v_att.company,
        'registration_code', v_reg.registration_code,
        'category', v_reg.category
      )
    );
  END IF;

  UPDATE public.qr_credentials SET status = 'used', used_at = now() WHERE id = v_cred.id;
  UPDATE public.registrations SET checked_in_at = now() WHERE id = v_reg.id;

  INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info)
  VALUES (v_event.organization_id, p_event_id, v_reg.id, v_cred.id, v_uid, 'qr_camera', 'green', 'Acceso autorizado', p_device_info);

  RETURN jsonb_build_object(
    'status', 'green',
    'code', 'AUTHORIZED',
    'message', 'Acceso autorizado. Asistente registrado correctamente.',
    'checked_in_at', now(),
    'attendee', jsonb_build_object(
      'full_name', v_att.first_name || ' ' || v_att.last_name,
      'document', v_att.document_type || ' ' || v_att.document_number,
      'company', v_att.company,
      'registration_code', v_reg.registration_code,
      'category', v_reg.category
    )
  );
END;
$$;

-- Update manual_checkin_registration to include category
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
      'attendee', jsonb_build_object(
        'full_name', v_att.first_name || ' ' || v_att.last_name,
        'document', v_att.document_type || ' ' || v_att.document_number,
        'company', v_att.company,
        'registration_code', v_reg.registration_code,
        'category', v_reg.category
      )
    );
  END IF;

  UPDATE public.qr_credentials SET status = 'used', used_at = now()
  WHERE registration_id = v_reg.id AND status = 'active';
  UPDATE public.registrations SET checked_in_at = now() WHERE id = v_reg.id;

  INSERT INTO public.check_ins (organization_id, event_id, registration_id, scanned_by, method, result, reason, device_info)
  VALUES (v_reg.organization_id, p_event_id, v_reg.id, v_uid, 'manual_lookup', 'green', 'Acceso manual autorizado', p_device_info);

  RETURN jsonb_build_object(
    'status', 'green',
    'code', 'AUTHORIZED',
    'message', 'Acceso autorizado. Asistente registrado correctamente.',
    'checked_in_at', now(),
    'attendee', jsonb_build_object(
      'full_name', v_att.first_name || ' ' || v_att.last_name,
      'document', v_att.document_type || ' ' || v_att.document_number,
      'company', v_att.company,
      'registration_code', v_reg.registration_code,
      'category', v_reg.category
    )
  );
END;
$$;

-- Update get_event_dashboard_stats to include by_category breakdown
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
  v_by_category jsonb;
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

  SELECT COALESCE(jsonb_agg(t ORDER BY t.count DESC), '[]'::jsonb)
  INTO v_by_category
  FROM (
    SELECT COALESCE(category, 'General') AS category,
           count(*)::integer AS count,
           count(*) FILTER (WHERE checked_in_at IS NOT NULL)::integer AS checked_in
    FROM public.registrations
    WHERE event_id = p_event_id AND status <> 'cancelled'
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
    'checkins_by_hour', v_checkins_by_hour,
    'by_category', v_by_category
  );
END;
$$;

-- Update get_confirmed_attendee_pass to include category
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
    'category', COALESCE(v_reg.category, 'General'),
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

GRANT EXECUTE ON FUNCTION public.register_attendee_for_event(uuid, text, text, text, text, text, text, text, text, text, jsonb, boolean, text, text) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
