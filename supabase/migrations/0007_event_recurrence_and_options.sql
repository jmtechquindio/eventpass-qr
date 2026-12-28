-- 0007_event_recurrence_and_options.sql
-- Adds event recurrence, attendance-only mode, and independent optional Diploma / Carnet toggles.

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS is_recurring boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recurrence_rule text NOT NULL DEFAULT 'single'
    CHECK (recurrence_rule IN ('single', 'daily', 'weekly', 'custom')),
  ADD COLUMN IF NOT EXISTS allow_multiple_checkins boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS attendance_only boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS diploma_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS carnet_enabled boolean NOT NULL DEFAULT false;

-- Preserve existing certificate_enabled configuration
UPDATE public.events
SET
  diploma_enabled = COALESCE(certificate_enabled, false),
  carnet_enabled = COALESCE(certificate_enabled, false)
WHERE certificate_enabled = true
  AND diploma_enabled = false
  AND carnet_enabled = false;

-- Allow atomic per-day check-in when allow_multiple_checkins = true, while keeping strict 1-per-event when false
ALTER TABLE public.check_ins
  ADD COLUMN IF NOT EXISTS checkin_bucket text NOT NULL DEFAULT 'single';

DROP INDEX IF EXISTS public.idx_check_ins_one_valid_per_registration;

CREATE UNIQUE INDEX IF NOT EXISTS idx_check_ins_one_valid_per_bucket
  ON public.check_ins(registration_id, checkin_bucket)
  WHERE result = 'green' AND registration_id IS NOT NULL;

-- Update validate_and_checkin_qr to respect allow_multiple_checkins (1 per day vs 1 total)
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
  v_bucket text;
BEGIN
  IF v_uid IS NULL OR NOT public.has_event_role(v_uid, p_event_id, ARRAY['org_admin', 'event_coordinator', 'access_staff']) THEN
    RAISE EXCEPTION 'No autorizado para validar ingresos en este evento';
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF v_event.id IS NULL THEN
    RETURN jsonb_build_object('status', 'red', 'code', 'EVENT_NOT_FOUND', 'message', 'Evento no encontrado');
  END IF;

  v_bucket := CASE
    WHEN v_event.is_recurring AND v_event.allow_multiple_checkins
      THEN to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')
    ELSE 'single'
  END;

  v_token_hash := encode(digest(trim(p_raw_token), 'sha256'), 'hex');

  SELECT * INTO v_cred
  FROM public.qr_credentials
  WHERE token_hash = v_token_hash AND event_id = p_event_id
  FOR UPDATE;

  IF v_cred.id IS NULL THEN
    INSERT INTO public.check_ins (organization_id, event_id, scanned_by, method, result, reason, device_info, checkin_bucket)
    VALUES (v_event.organization_id, p_event_id, v_uid, 'qr_scan', 'red', 'Código QR inválido o no corresponde a este evento', p_device_info, v_bucket);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'INVALID_QR',
      'message', 'Código QR inválido o no corresponde a este evento'
    );
  END IF;

  SELECT * INTO v_reg FROM public.registrations WHERE id = v_cred.registration_id FOR UPDATE;
  SELECT * INTO v_att FROM public.attendees WHERE id = v_reg.attendee_id;

  IF v_cred.status = 'revoked' THEN
    INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info, checkin_bucket)
    VALUES (v_event.organization_id, p_event_id, v_reg.id, v_cred.id, v_uid, 'qr_scan', 'red', 'Código QR revocado o reemplazado', p_device_info, v_bucket);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'REVOKED_QR',
      'message', 'Código QR inválido o reemplazado por uno nuevo'
    );
  END IF;

  IF v_reg.status = 'cancelled' THEN
    INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info, checkin_bucket)
    VALUES (v_event.organization_id, p_event_id, v_reg.id, v_cred.id, v_uid, 'qr_scan', 'red', 'Inscripción cancelada', p_device_info, v_bucket);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'CANCELLED',
      'message', 'Inscripción cancelada'
    );
  END IF;

  -- Check if already checked in for the active bucket ('single' or today's date)
  SELECT min(created_at) INTO v_first_checkin
  FROM public.check_ins
  WHERE registration_id = v_reg.id
    AND result = 'green'
    AND checkin_bucket = v_bucket;

  IF v_first_checkin IS NOT NULL OR (v_bucket = 'single' AND (v_cred.status = 'used' OR v_reg.checked_in_at IS NOT NULL)) THEN
    v_first_checkin := COALESCE(v_first_checkin, v_reg.checked_in_at);

    INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info, checkin_bucket)
    VALUES (v_event.organization_id, p_event_id, v_reg.id, v_cred.id, v_uid, 'qr_scan', 'red', 'ESTE ASISTENTE YA FUE REGISTRADO', p_device_info, v_bucket);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'ALREADY_USED',
      'message', CASE
        WHEN v_bucket = 'single' THEN 'ESTE ASISTENTE YA FUE REGISTRADO'
        ELSE 'ESTE ASISTENTE YA REGISTRÓ ASISTENCIA HOY'
      END,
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
    INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info, checkin_bucket)
    VALUES (v_event.organization_id, p_event_id, v_reg.id, v_cred.id, v_uid, 'qr_scan', 'yellow', 'Requiere revisión administrativa', p_device_info, v_bucket);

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

  IF v_bucket = 'single' THEN
    UPDATE public.qr_credentials SET status = 'used', used_at = now() WHERE id = v_cred.id;
  END IF;
  UPDATE public.registrations SET checked_in_at = COALESCE(checked_in_at, now()) WHERE id = v_reg.id;

  INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info, checkin_bucket)
  VALUES (v_event.organization_id, p_event_id, v_reg.id, v_cred.id, v_uid, 'qr_scan', 'green', 'Acceso autorizado', p_device_info, v_bucket);

  RETURN jsonb_build_object(
    'status', 'green',
    'code', 'AUTHORIZED',
    'message', CASE
      WHEN v_bucket = 'single' THEN 'Acceso autorizado. Asistente registrado correctamente.'
      ELSE 'Asistencia del día registrada correctamente.'
    END,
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

-- Update manual_checkin_registration with the same recurrence/bucket logic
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
  v_event public.events;
  v_reg public.registrations;
  v_att public.attendees;
  v_first_checkin timestamptz;
  v_bucket text;
BEGIN
  IF v_uid IS NULL OR NOT public.has_event_role(v_uid, p_event_id, ARRAY['org_admin', 'event_coordinator', 'access_staff']) THEN
    RAISE EXCEPTION 'No autorizado para registrar ingresos en este evento';
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  v_bucket := CASE
    WHEN v_event.is_recurring AND v_event.allow_multiple_checkins
      THEN to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')
    ELSE 'single'
  END;

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = p_registration_id AND event_id = p_event_id
  FOR UPDATE;

  IF v_reg.id IS NULL THEN
    RETURN jsonb_build_object('status', 'red', 'code', 'NOT_FOUND', 'message', 'Inscripción no encontrada en este evento');
  END IF;

  SELECT * INTO v_att FROM public.attendees WHERE id = v_reg.attendee_id;

  IF v_reg.status = 'cancelled' THEN
    INSERT INTO public.check_ins (organization_id, event_id, registration_id, scanned_by, method, result, reason, device_info, checkin_bucket)
    VALUES (v_reg.organization_id, p_event_id, v_reg.id, v_uid, 'manual_lookup', 'red', 'Inscripción cancelada', p_device_info, v_bucket);
    RETURN jsonb_build_object('status', 'red', 'code', 'CANCELLED', 'message', 'Inscripción cancelada');
  END IF;

  SELECT min(created_at) INTO v_first_checkin
  FROM public.check_ins
  WHERE registration_id = v_reg.id
    AND result = 'green'
    AND checkin_bucket = v_bucket;

  IF v_first_checkin IS NOT NULL OR (v_bucket = 'single' AND v_reg.checked_in_at IS NOT NULL) THEN
    v_first_checkin := COALESCE(v_first_checkin, v_reg.checked_in_at);

    INSERT INTO public.check_ins (organization_id, event_id, registration_id, scanned_by, method, result, reason, device_info, checkin_bucket)
    VALUES (v_reg.organization_id, p_event_id, v_reg.id, v_uid, 'manual_lookup', 'red', 'ESTE ASISTENTE YA FUE REGISTRADO', p_device_info, v_bucket);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'ALREADY_USED',
      'message', CASE
        WHEN v_bucket = 'single' THEN 'ESTE ASISTENTE YA FUE REGISTRADO'
        ELSE 'ESTE ASISTENTE YA REGISTRÓ ASISTENCIA HOY'
      END,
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

  IF v_bucket = 'single' THEN
    UPDATE public.qr_credentials SET status = 'used', used_at = now()
    WHERE registration_id = v_reg.id AND status = 'active';
  END IF;
  UPDATE public.registrations SET checked_in_at = COALESCE(checked_in_at, now()) WHERE id = v_reg.id;

  INSERT INTO public.check_ins (organization_id, event_id, registration_id, scanned_by, method, result, reason, device_info, checkin_bucket)
  VALUES (v_reg.organization_id, p_event_id, v_reg.id, v_uid, 'manual_lookup', 'green', 'Acceso manual autorizado', p_device_info, v_bucket);

  RETURN jsonb_build_object(
    'status', 'green',
    'code', 'AUTHORIZED',
    'message', CASE
      WHEN v_bucket = 'single' THEN 'Acceso autorizado. Asistente registrado correctamente.'
      ELSE 'Asistencia del día registrada correctamente.'
    END,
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

-- Update get_confirmed_attendee_pass to expose optional diploma_enabled, carnet_enabled, attendance_only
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
      'attendance_only', COALESCE(v_event.attendance_only, false),
      'certificate_enabled', COALESCE(v_event.certificate_enabled, false) OR COALESCE(v_event.diploma_enabled, false) OR COALESCE(v_event.carnet_enabled, false),
      'diploma_enabled', COALESCE(v_event.diploma_enabled, COALESCE(v_event.certificate_enabled, false)),
      'carnet_enabled', COALESCE(v_event.carnet_enabled, COALESCE(v_event.certificate_enabled, false)),
      'certificate_signer_name', v_event.certificate_signer_name,
      'certificate_signer_title', v_event.certificate_signer_title,
      'diploma_template_url', v_event.diploma_template_url,
      'carnet_template_url', v_event.carnet_template_url,
      'diploma_layout', v_event.diploma_layout,
      'carnet_layout', v_event.carnet_layout
    ),
    'branding', jsonb_build_object(
      'organizer_display_name', v_branding.organizer_display_name,
      'primary_color', COALESCE(v_branding.primary_color, '#0B2D5B'),
      'secondary_color', COALESCE(v_branding.secondary_color, '#0077C8')
    )
  );
END;
$$;

NOTIFY pgrst, 'reload schema';
