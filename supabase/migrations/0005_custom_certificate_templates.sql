-- 0005_custom_certificate_templates.sql
-- Allows organizers to upload custom Diploma and Carnet background templates and configure Name + Document placement.

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS diploma_template_url text,
  ADD COLUMN IF NOT EXISTS carnet_template_url text,
  ADD COLUMN IF NOT EXISTS diploma_layout jsonb NOT NULL DEFAULT '{"nameY": 52, "docY": 60, "nameSize": 24, "docSize": 13, "textColor": "#0B2D5B"}'::jsonb,
  ADD COLUMN IF NOT EXISTS carnet_layout jsonb NOT NULL DEFAULT '{"nameY": 54, "docY": 63, "nameSize": 14, "docSize": 10, "textColor": "#0B2D5B", "showQr": true}'::jsonb;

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
