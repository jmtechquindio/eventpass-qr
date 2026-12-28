-- 0008_recurring_per_session_qr.sql
-- Issues a brand-new single-use QR credential per attendee for each recurring session/day.

ALTER TABLE public.qr_credentials
  ADD COLUMN IF NOT EXISTS valid_for_date date,
  ADD COLUMN IF NOT EXISTS session_label text;

CREATE INDEX IF NOT EXISTS idx_qr_credentials_session
  ON public.qr_credentials(event_id, valid_for_date);

-- RPC: Issue new single-use QR credentials for all confirmed attendees of a recurring event
CREATE OR REPLACE FUNCTION public.issue_recurring_qr_for_period(
  p_event_id uuid,
  p_session_date date DEFAULT (now() AT TIME ZONE 'UTC')::date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events;
  v_reg RECORD;
  v_raw_token text;
  v_token_hash text;
  v_issued jsonb := '[]'::jsonb;
  v_label text := to_char(p_session_date, 'YYYY-MM-DD');
BEGIN
  IF v_uid IS NULL OR NOT public.has_event_role(v_uid, p_event_id, ARRAY['org_admin', 'event_coordinator']) THEN
    RAISE EXCEPTION 'No autorizado para generar QRs de sesión en este evento';
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF v_event.id IS NULL THEN
    RAISE EXCEPTION 'Evento no encontrado';
  END IF;

  IF NOT v_event.is_recurring THEN
    RAISE EXCEPTION 'Este evento no está configurado como recurrente';
  END IF;

  -- Revoke previous active QR credentials for this event so old QRs cannot be reused
  UPDATE public.qr_credentials
  SET status = 'revoked', revoked_at = now()
  WHERE event_id = p_event_id
    AND status = 'active';

  FOR v_reg IN
    SELECT
      r.id AS registration_id,
      r.organization_id,
      r.registration_code,
      r.category,
      a.first_name,
      a.last_name,
      a.document_type,
      a.document_number,
      a.email
    FROM public.registrations r
    JOIN public.attendees a ON a.id = r.attendee_id
    WHERE r.event_id = p_event_id
      AND r.status <> 'cancelled'
    ORDER BY r.created_at ASC
  LOOP
    v_raw_token := encode(gen_random_bytes(32), 'hex');
    v_token_hash := encode(digest(v_raw_token, 'sha256'), 'hex');

    INSERT INTO public.qr_credentials (
      organization_id, event_id, registration_id, token_hash, token_hint, status, valid_for_date, session_label
    )
    VALUES (
      v_reg.organization_id,
      p_event_id,
      v_reg.registration_id,
      v_token_hash,
      right(v_raw_token, 6),
      'active',
      p_session_date,
      v_label
    );

    v_issued := v_issued || jsonb_build_object(
      'registration_id', v_reg.registration_id,
      'registration_code', v_reg.registration_code,
      'category', COALESCE(v_reg.category, 'General'),
      'full_name', v_reg.first_name || ' ' || v_reg.last_name,
      'document', v_reg.document_type || ' ' || v_reg.document_number,
      'email', v_reg.email,
      'session_date', v_label,
      'qr_token', v_raw_token
    );
  END LOOP;

  INSERT INTO public.audit_logs (organization_id, event_id, actor_id, action, entity_type, metadata)
  VALUES (
    v_event.organization_id,
    p_event_id,
    v_uid,
    'recurring_qr_issued',
    'qr_credentials',
    jsonb_build_object('session_date', v_label, 'count', jsonb_array_length(v_issued))
  );

  RETURN jsonb_build_object(
    'session_date', v_label,
    'count', jsonb_array_length(v_issued),
    'credentials', v_issued
  );
END;
$$;

-- Update validate_and_checkin_qr: each newly issued session QR is strictly single-use and maps to its valid_for_date bucket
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

  v_token_hash := encode(digest(trim(p_raw_token), 'sha256'), 'hex');

  SELECT * INTO v_cred
  FROM public.qr_credentials
  WHERE token_hash = v_token_hash AND event_id = p_event_id
  FOR UPDATE;

  IF v_cred.id IS NULL THEN
    v_bucket := CASE
      WHEN v_event.is_recurring THEN to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')
      ELSE 'single'
    END;

    INSERT INTO public.check_ins (organization_id, event_id, scanned_by, method, result, reason, device_info, checkin_bucket)
    VALUES (v_event.organization_id, p_event_id, v_uid, 'qr_scan', 'red', 'Código QR inválido o no corresponde a este evento', p_device_info, v_bucket);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'INVALID_QR',
      'message', 'Código QR inválido o no corresponde a este evento'
    );
  END IF;

  v_bucket := CASE
    WHEN v_cred.valid_for_date IS NOT NULL THEN to_char(v_cred.valid_for_date, 'YYYY-MM-DD')
    WHEN v_event.is_recurring AND v_event.allow_multiple_checkins THEN to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')
    ELSE 'single'
  END;

  SELECT * INTO v_reg FROM public.registrations WHERE id = v_cred.registration_id FOR UPDATE;
  SELECT * INTO v_att FROM public.attendees WHERE id = v_reg.attendee_id;

  IF v_cred.status = 'revoked' THEN
    INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info, checkin_bucket)
    VALUES (v_event.organization_id, p_event_id, v_reg.id, v_cred.id, v_uid, 'qr_scan', 'red', 'Código QR revocado o reemplazado por nueva sesión', p_device_info, v_bucket);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'REVOKED_QR',
      'message', 'Código QR revocado o reemplazado por uno de una nueva sesión'
    );
  END IF;

  IF v_cred.valid_for_date IS NOT NULL AND v_cred.valid_for_date < (now() AT TIME ZONE 'America/Bogota')::date THEN
    INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info, checkin_bucket)
    VALUES (v_event.organization_id, p_event_id, v_reg.id, v_cred.id, v_uid, 'qr_scan', 'red', 'Código QR vencido de una sesión pasada (' || to_char(v_cred.valid_for_date, 'YYYY-MM-DD') || ')', p_device_info, v_bucket);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'EXPIRED_SESSION_QR',
      'message', 'Código QR vencido: pertenecía a una fecha pasada (' || to_char(v_cred.valid_for_date, 'YYYY-MM-DD') || ')'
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

  SELECT min(created_at) INTO v_first_checkin
  FROM public.check_ins
  WHERE registration_id = v_reg.id
    AND result = 'green'
    AND checkin_bucket = v_bucket;

  IF v_cred.status = 'used' OR v_first_checkin IS NOT NULL OR (v_bucket = 'single' AND v_reg.checked_in_at IS NOT NULL) THEN
    v_first_checkin := COALESCE(v_first_checkin, v_reg.checked_in_at);

    INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info, checkin_bucket)
    VALUES (v_event.organization_id, p_event_id, v_reg.id, v_cred.id, v_uid, 'qr_scan', 'red', 'ESTE ASISTENTE YA FUE REGISTRADO', p_device_info, v_bucket);

    RETURN jsonb_build_object(
      'status', 'red',
      'code', 'ALREADY_USED',
      'message', CASE
        WHEN v_bucket = 'single' THEN 'ESTE ASISTENTE YA FUE REGISTRADO'
        ELSE 'ESTE ASISTENTE YA REGISTRÓ ASISTENCIA EN ESTA SESIÓN (' || v_bucket || ')'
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

  -- Every newly issued session QR (or single QR) is marked used upon successful scan
  UPDATE public.qr_credentials SET status = 'used', used_at = now() WHERE id = v_cred.id;
  UPDATE public.registrations SET checked_in_at = COALESCE(checked_in_at, now()) WHERE id = v_reg.id;

  INSERT INTO public.check_ins (organization_id, event_id, registration_id, qr_credential_id, scanned_by, method, result, reason, device_info, checkin_bucket)
  VALUES (v_event.organization_id, p_event_id, v_reg.id, v_cred.id, v_uid, 'qr_scan', 'green', 'Acceso autorizado', p_device_info, v_bucket);

  RETURN jsonb_build_object(
    'status', 'green',
    'code', 'AUTHORIZED',
    'message', CASE
      WHEN v_bucket = 'single' THEN 'Acceso autorizado. Asistente registrado correctamente.'
      ELSE 'Asistencia de sesión (' || v_bucket || ') registrada correctamente.'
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

GRANT EXECUTE ON FUNCTION public.issue_recurring_qr_for_period(uuid, date) TO authenticated;
NOTIFY pgrst, 'reload schema';
