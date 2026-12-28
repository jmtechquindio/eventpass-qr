import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { CalendarDays, MapPin, ShieldCheck, Users } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@/services/supabase';
import type { PublicEventPayload } from '@/types/domain';
import { formatDateOnly } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { DigitalAccreditation } from '@/modules/qr/DigitalAccreditation';
import { SupabaseConfigBanner } from '@/components/SupabaseConfigBanner';

interface RegistrationResult {
  registration_id: string;
  registration_code: string;
  category?: string;
  qr_token: string;
  attendee: {
    first_name: string;
    last_name: string;
    document_type: string;
    document_number: string;
    email: string;
    company?: string | null;
  };
}

export function PublicEventPage() {
  const { slug } = useParams<{ slug: string }>();
  const [payload, setPayload] = useState<PublicEventPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [formValues, setFormValues] = useState<Record<string, string | boolean>>({
    document_type: 'CC',
    category: 'General',
  });
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<RegistrationResult | null>(null);

  useEffect(() => {
    if (!supabase || !slug) {
      setLoading(false);
      return;
    }
    supabase
      .rpc('get_public_event_by_slug', { p_slug: slug })
      .then(({ data, error }) => {
        if (error || !data) {
          setNotFound(true);
        } else {
          setPayload(data as PublicEventPayload);
        }
        setLoading(false);
      });
  }, [slug]);

  if (!isSupabaseConfigured) return <SupabaseConfigBanner />;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-sm text-slate-500 animate-pulse">Cargando evento...</div>
      </div>
    );
  }

  if (notFound || !payload) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md text-center space-y-2">
          <h1 className="text-lg font-semibold text-slate-900">Evento no disponible</h1>
          <p className="text-sm text-slate-500">
            El enlace no existe o el evento aún no ha sido publicado.
          </p>
        </div>
      </div>
    );
  }

  const { event, branding, fields } = payload;
  const capacityReached = event.remaining_capacity <= 0;

  const handleFieldChange = (key: string, val: string | boolean) => {
    setFormValues((prev) => ({ ...prev, [key]: val }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setSubmitError(null);

    // Client-side validation for required enabled fields
    for (const f of fields) {
      if (f.is_required) {
        const val = formValues[f.field_key];
        if (val === undefined || val === '' || val === false) {
          setSubmitError(`El campo "${f.label}" es obligatorio.`);
          return;
        }
      }
      if (f.field_type === 'email' && formValues[f.field_key]) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(String(formValues[f.field_key]))) {
          setSubmitError('Ingresa un correo electrónico válido.');
          return;
        }
      }
    }

    if (event.require_privacy_consent && !privacyAccepted) {
      setSubmitError('Debes aceptar la autorización de tratamiento de datos personales.');
      return;
    }

    const customAnswers: Record<string, string | boolean> = {};
    for (const f of fields) {
      if (!f.is_system && formValues[f.field_key] !== undefined) {
        customAnswers[f.field_key] = formValues[f.field_key];
      }
    }

    setSubmitting(true);
    const { data, error } = await supabase.rpc('register_attendee_for_event', {
      p_event_id: event.id,
      p_first_name: String(formValues.first_name || ''),
      p_last_name: String(formValues.last_name || ''),
      p_document_type: String(formValues.document_type || 'CC'),
      p_document_number: String(formValues.document_number || ''),
      p_email: String(formValues.email || ''),
      p_phone: formValues.phone ? String(formValues.phone) : null,
      p_company: formValues.company ? String(formValues.company) : null,
      p_job_title: formValues.job_title ? String(formValues.job_title) : null,
      p_city: formValues.city ? String(formValues.city) : null,
      p_custom_answers: customAnswers,
      p_privacy_accepted: privacyAccepted,
      p_source: 'public',
      p_category: String(formValues.category || 'General'),
    });
    setSubmitting(false);

    if (error) {
      setSubmitError(error.message);
      return;
    }

    const regResult = data as RegistrationResult;
    setResult(regResult);

    // Send confirmation email in background (non-blocking)
    supabase.functions
      ?.invoke('send-accreditation-email', {
        body: {
          event_id: event.id,
          registration_id: regResult.registration_id,
          recipient_email: regResult.attendee.email,
          attendee_name: `${regResult.attendee.first_name} ${regResult.attendee.last_name}`,
          event_name: event.name,
          registration_code: regResult.registration_code,
          primary_color: branding.primary_color,
          organizer_name: branding.organizer_display_name,
          template_type: 'confirmation',
        },
      })
      .catch(() => {
        // Non-blocking email notification
      });
  };

  return (
    <div
      className="min-h-screen py-8 px-4 sm:px-6"
      style={{ backgroundColor: branding.background_color || '#F8FAFC' }}
    >
      <div className="max-w-2xl mx-auto space-y-6">
        {result ? (
          <div className="space-y-4">
            <DigitalAccreditation
              event={event}
              branding={branding}
              registrationCode={result.registration_code}
              category={result.category || String(formValues.category || 'General')}
              qrToken={result.qr_token}
              attendee={result.attendee}
            />
          </div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-3xl shadow-sm border border-slate-200/80 overflow-hidden"
          >
            {/* Cover */}
            {branding.cover_image_url ? (
              <img
                src={branding.cover_image_url}
                alt={event.name}
                className="h-44 sm:h-56 w-full object-cover"
              />
            ) : (
              <div
                className="h-32 w-full"
                style={{
                  background: `linear-gradient(135deg, ${branding.primary_color}, ${branding.secondary_color})`,
                }}
              />
            )}

            <div className="p-6 sm:p-8 space-y-6">
              {/* Event Header */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                {branding.logo_url && (
                  <img
                    src={branding.logo_url}
                    alt={branding.organizer_display_name || event.name}
                    className="h-16 w-16 rounded-2xl object-contain border border-slate-200 bg-white p-1.5 shrink-0"
                  />
                )}
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {branding.organizer_display_name || 'Evento Oficial'}
                  </p>
                  <h1
                    className="text-2xl sm:text-3xl font-bold tracking-tight mt-0.5"
                    style={{ color: branding.primary_color }}
                  >
                    {event.name}
                  </h1>
                </div>
              </div>

              {/* Event Metadata */}
              <div className="flex flex-wrap gap-4 text-xs sm:text-sm text-slate-600 bg-slate-50 p-4 rounded-2xl border border-slate-100">
                <span className="flex items-center gap-1.5">
                  <CalendarDays className="h-4 w-4 text-slate-400" />
                  {formatDateOnly(event.starts_at)}
                  {event.schedule_text ? ` · ${event.schedule_text}` : ''}
                </span>
                {event.location && (
                  <span className="flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-slate-400" />
                    {event.location}
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-slate-400" />
                  {capacityReached
                    ? 'Cupos agotados'
                    : `${event.remaining_capacity} cupos disponibles`}
                </span>
              </div>

              {(branding.welcome_title || branding.welcome_message) && (
                <div className="space-y-1">
                  {branding.welcome_title && (
                    <h2 className="text-base font-semibold text-slate-900">
                      {branding.welcome_title}
                    </h2>
                  )}
                  {branding.welcome_message && (
                    <p className="text-sm text-slate-600">{branding.welcome_message}</p>
                  )}
                </div>
              )}

              {!event.public_registration_enabled || capacityReached ? (
                <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-sm">
                  {capacityReached
                    ? 'Lo sentimos, la capacidad máxima de este evento ha sido alcanzada.'
                    : 'El registro público se encuentra cerrado actualmente para este evento.'}
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  {submitError && (
                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
                      {submitError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {fields.map((field) => {
                      const val = formValues[field.field_key];
                      if (field.field_type === 'select') {
                        return (
                          <Select
                            key={field.id}
                            label={field.label}
                            required={field.is_required}
                            value={String(val ?? '')}
                            onChange={(e) => handleFieldChange(field.field_key, e.target.value)}
                          >
                            <option value="">Selecciona una opción</option>
                            {(field.options || []).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </Select>
                        );
                      }
                      if (field.field_type === 'textarea') {
                        return (
                          <div key={field.id} className="sm:col-span-2">
                            <Textarea
                              label={field.label}
                              required={field.is_required}
                              rows={3}
                              value={String(val ?? '')}
                              onChange={(e) => handleFieldChange(field.field_key, e.target.value)}
                            />
                          </div>
                        );
                      }
                      if (field.field_type === 'checkbox') {
                        return (
                          <label
                            key={field.id}
                            className="sm:col-span-2 flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer py-1"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(val)}
                              onChange={(e) => handleFieldChange(field.field_key, e.target.checked)}
                            />
                            {field.label}
                            {field.is_required && <span className="text-rose-500">*</span>}
                          </label>
                        );
                      }
                      return (
                        <Input
                          key={field.id}
                          label={field.label}
                          type={
                            field.field_type === 'email'
                              ? 'email'
                              : field.field_type === 'number'
                              ? 'number'
                              : field.field_type === 'phone'
                              ? 'tel'
                              : 'text'
                          }
                          required={field.is_required}
                          placeholder={field.placeholder || ''}
                          value={String(val ?? '')}
                          onChange={(e) => handleFieldChange(field.field_key, e.target.value)}
                        />
                      );
                    })}
                  </div>

                  {event.available_categories && event.available_categories.length > 0 && (
                    <Select
                      label="Categoría de asistencia"
                      value={String(formValues.category || 'General')}
                      onChange={(e) => handleFieldChange('category', e.target.value)}
                    >
                      {event.available_categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </Select>
                  )}

                  {event.require_privacy_consent && (
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                      <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer leading-relaxed">
                        <input
                          type="checkbox"
                          checked={privacyAccepted}
                          onChange={(e) => setPrivacyAccepted(e.target.checked)}
                          className="mt-0.5 rounded border-slate-300"
                        />
                        <span>
                          <strong className="text-slate-800 inline-flex items-center gap-1 mr-1">
                            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                            Autorización de datos personales:
                          </strong>
                          {event.privacy_notice_text}
                          {event.privacy_policy_url && (
                            <a
                              href={event.privacy_policy_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="ml-1.5 text-[#0077C8] font-medium hover:underline"
                            >
                              Ver política completa
                            </a>
                          )}
                        </span>
                      </label>
                    </div>
                  )}

                  <Button
                    type="submit"
                    size="lg"
                    className="w-full"
                    loading={submitting}
                    style={{ backgroundColor: branding.secondary_color }}
                  >
                    Confirmar Inscripción y Generar QR
                  </Button>
                </form>
              )}
            </div>
          </motion.div>
        )}

        {branding.show_platform_brand && (
          <p className="text-center text-xs text-slate-400">
            Powered by EventPass QR
          </p>
        )}
      </div>
    </div>
  );
}
