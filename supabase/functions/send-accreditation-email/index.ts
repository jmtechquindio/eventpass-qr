// Supabase Edge Function: send-accreditation-email
// Sends branded HTML accreditation emails via Resend API.
// Validates registration_id & event_id against PostgreSQL to prevent arbitrary email relay and HTML injection.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHexColor(value: string | null | undefined, fallback = '#0B2D5B'): string {
  if (value && /^#[0-9a-fA-F]{6}$/.test(value.trim())) return value.trim();
  return fallback;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const resendKey = Deno.env.get('RESEND_API_KEY');
    const emailFrom = Deno.env.get('EMAIL_FROM') || 'KIRMA EventPass QR <onboarding@resend.dev>';

    const supabase = createClient(supabaseUrl, serviceKey);
    const body = await req.json();
    const event_id = body.event_id || body.eventId;
    const registration_id = body.registration_id || body.registrationId;
    const template_type = body.template_type || body.templateType || 'confirmation';
    const session_date = body.session_date || body.sessionDate || null;
    const qr_base64 = typeof body.qr_base64 === 'string' && body.qr_base64.length < 200000 ? body.qr_base64 : null;

    if (!event_id || !registration_id) {
      return new Response(
        JSON.stringify({ sent: false, error: 'event_id y registration_id son obligatorios.' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      );
    }

    // Authoritative lookup in PostgreSQL — never trust client-supplied recipient or text
    const { data: reg, error: regErr } = await supabase
      .from('registrations')
      .select('id, organization_id, event_id, registration_code, status, attendees(first_name, last_name, email), events(name, event_branding(organizer_display_name, primary_color))')
      .eq('id', registration_id)
      .eq('event_id', event_id)
      .neq('status', 'cancelled')
      .maybeSingle();

    if (regErr || !reg || !reg.attendees || !reg.events) {
      return new Response(
        JSON.stringify({ sent: false, error: 'Inscripción válida no encontrada para este evento.' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 404 }
      );
    }

    const att = reg.attendees as unknown as { first_name: string; last_name: string; email: string };
    const ev = reg.events as unknown as {
      name: string;
      event_branding?: { organizer_display_name?: string | null; primary_color?: string | null } | null;
    };

    const recipient_email = att.email;
    const attendee_name = escapeHtml(`${att.first_name} ${att.last_name}`);
    const event_name = escapeHtml(ev.name);
    const registration_code = escapeHtml(reg.registration_code);
    const organizer_name = escapeHtml(ev.event_branding?.organizer_display_name || 'Organizador');
    const primary_color = safeHexColor(ev.event_branding?.primary_color);

    if (!resendKey) {
      await supabase.from('email_notifications').insert({
        organization_id: reg.organization_id,
        event_id,
        registration_id,
        recipient_email,
        template_type,
        status: 'provider_not_configured',
        error_message: 'RESEND_API_KEY no configurada en el servidor.',
      });

      return new Response(
        JSON.stringify({
          sent: false,
          status: 'provider_not_configured',
          message: 'Proveedor de correo no configurado (RESEND_API_KEY faltante).',
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      );
    }

    const sessionBlock = session_date
      ? `<p style="margin: 12px 0; padding: 10px 14px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 10px; font-size: 13px; color: #1e3a8a;"><strong>Nueva Sesión / Fecha asignada:</strong> ${escapeHtml(String(session_date))}. Tu código QR anterior ha sido reemplazado por el nuevo pase adjunto.</p>`
      : '';

    const html = `
      <div style="font-family: sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
        <div style="background: ${primary_color}; color: #ffffff; padding: 24px;">
          <p style="margin: 0; font-size: 12px; opacity: 0.85;">${organizer_name}</p>
          <h1 style="margin: 6px 0 0; font-size: 20px;">${event_name}</h1>
        </div>
        <div style="padding: 24px; color: #0f172a;">
          <p>Hola <strong>${attendee_name}</strong>,</p>
          <p>Tu inscripción está confirmada con el código <strong>${registration_code}</strong>.</p>
          ${sessionBlock}
          <p style="font-size: 13px; color: #475569;">Presenta tu acreditación QR en el punto de registro el día del evento.</p>
        </div>
      </div>
    `;

    const emailPayload: Record<string, unknown> = {
      from: emailFrom,
      to: [recipient_email],
      subject: session_date
        ? `Nuevo pase QR (${String(session_date)}): ${ev.name}`
        : `Confirmación e ingreso: ${ev.name}`,
      html,
    };

    if (qr_base64) {
      emailPayload.attachments = [
        {
          filename: `qr-${reg.registration_code}${session_date ? `-${String(session_date)}` : ''}.png`,
          content: qr_base64,
        },
      ];
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(emailPayload),
    });

    const data = await res.json();
    if (!res.ok) {
      await supabase.from('email_notifications').insert({
        organization_id: reg.organization_id,
        event_id,
        registration_id,
        recipient_email,
        template_type,
        status: 'failed',
        error_message: JSON.stringify(data),
      });
      return new Response(JSON.stringify({ sent: false, error: data }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      });
    }

    await supabase.from('email_notifications').insert({
      organization_id: reg.organization_id,
      event_id,
      registration_id,
      recipient_email,
      template_type,
      status: 'sent',
      provider_message_id: data.id,
      sent_at: new Date().toISOString(),
    });

    return new Response(JSON.stringify({ sent: true, id: data.id }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500,
    });
  }
});
