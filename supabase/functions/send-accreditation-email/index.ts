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
    const emailFrom = Deno.env.get('EMAIL_FROM') || 'acreditaciones@eventpass.local';

    const supabase = createClient(supabaseUrl, serviceKey);
    const { organization_id, event_id, registration_id, recipient_email, attendee_name, event_name, registration_code, primary_color, organizer_name, template_type } =
      await req.json();

    if (!resendKey) {
      await supabase.from('email_notifications').insert({
        organization_id,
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
        organization_id,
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
      organization_id,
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
