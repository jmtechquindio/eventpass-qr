// Supabase Edge Function: send-accreditation-email
// Sends branded HTML accreditation emails via Resend API.
// If RESEND_API_KEY is not configured, records 'provider_not_configured' in email_notifications without simulating delivery.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const resendKey = Deno.env.get('RESEND_API_KEY');
    const emailFrom = Deno.env.get('EMAIL_FROM') || 'EventPass QR <onboarding@resend.dev>';

    const supabase = createClient(supabaseUrl, serviceKey);
    const body = await req.json();
    const organization_id = body.organization_id || body.organizationId || null;
    const event_id = body.event_id || body.eventId;
    const registration_id = body.registration_id || body.registrationId;
    const recipient_email = body.recipient_email || body.recipientEmail;
    const attendee_name = body.attendee_name || body.recipientName || 'Asistente';
    const event_name = body.event_name || body.eventName || 'Evento';
    const registration_code = body.registration_code || body.registrationCode || '';
    const primary_color = body.primary_color || body.primaryColor;
    const organizer_name = body.organizer_name || body.organizerName;
    const template_type = body.template_type || body.templateType;

    let resolvedOrgId = organization_id;
    if (!resolvedOrgId && event_id) {
      const { data: ev } = await supabase
        .from('events')
        .select('organization_id')
        .eq('id', event_id)
        .maybeSingle();
      resolvedOrgId = ev?.organization_id ?? null;
    }

    if (!resendKey) {
      await supabase.from('email_notifications').insert({
        organization_id: resolvedOrgId,
        event_id,
        registration_id,
        recipient_email,
        template_type: template_type || 'confirmation',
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

    const html = `
      <div style="font-family: sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
        <div style="background: ${primary_color || '#0F172A'}; color: #ffffff; padding: 24px;">
          <p style="margin: 0; font-size: 12px; opacity: 0.8;">${organizer_name || 'Organizador'}</p>
          <h1 style="margin: 6px 0 0; font-size: 20px;">${event_name}</h1>
        </div>
        <div style="padding: 24px; color: #0f172a;">
          <p>Hola <strong>${attendee_name}</strong>,</p>
          <p>Tu inscripción ha sido confirmada con el código <strong>${registration_code}</strong>.</p>
          <p style="font-size: 13px; color: #475569;">Presenta tu acreditación QR en el punto de registro el día del evento.</p>
        </div>
      </div>
    `;

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: emailFrom,
        to: [recipient_email],
        subject: `Confirmación e ingreso: ${event_name}`,
        html,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      await supabase.from('email_notifications').insert({
        organization_id: resolvedOrgId,
        event_id,
        registration_id,
        recipient_email,
        template_type: template_type || 'confirmation',
        status: 'failed',
        error_message: JSON.stringify(data),
      });
      return new Response(JSON.stringify({ sent: false, error: data }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      });
    }

    await supabase.from('email_notifications').insert({
      organization_id: resolvedOrgId,
      event_id,
      registration_id,
      recipient_email,
      template_type: template_type || 'confirmation',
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
