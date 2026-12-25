import { useEffect, useState } from 'react';
import { Award, BadgeCheck, IdCard, Save } from 'lucide-react';
import { supabase } from '@/services/supabase';
import type { EventBranding, EventRecord, RegistrationWithAttendee } from '@/types/domain';
import {
  generateCarnetPdf,
  generateDiplomaPdf,
} from '@/modules/certificates/pdfTemplates';
import { formatDateOnly } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';

interface Props {
  event: EventRecord;
  branding: EventBranding | null;
  onEventUpdated: () => void;
}

export function EventCertificatesTab({ event, branding, onEventUpdated }: Props) {
  const [enabled, setEnabled] = useState(event.certificate_enabled);
  const [minCheckins, setMinCheckins] = useState(event.certificate_min_checkins || 1);
  const [signerName, setSignerName] = useState(event.certificate_signer_name || '');
  const [signerTitle, setSignerTitle] = useState(event.certificate_signer_title || '');
  const [previewMode, setPreviewMode] = useState<'diploma' | 'carnet'>('diploma');
  const [saving, setSaving] = useState(false);
  const [eligibleRegs, setEligibleRegs] = useState<RegistrationWithAttendee[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const loadEligible = async () => {
      if (!supabase) return;
      const { data } = await supabase
        .from('registrations')
        .select('*, attendees(*)')
        .eq('event_id', event.id)
        .neq('status', 'cancelled')
        .not('checked_in_at', 'is', null)
        .order('checked_in_at', { ascending: false });

      if (data) {
        setEligibleRegs(data as unknown as RegistrationWithAttendee[]);
      }
    };
    loadEligible();
  }, [event.id]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setSaving(true);
    setFeedback(null);

    const { error } = await supabase
      .from('events')
      .update({
        certificate_enabled: enabled,
        certificate_min_checkins: minCheckins,
        certificate_signer_name: signerName || null,
        certificate_signer_title: signerTitle || null,
      })
      .eq('id', event.id);

    setSaving(false);
    if (error) {
      setFeedback(`Error: ${error.message}`);
    } else {
      setFeedback('Configuración de diplomas y carnets guardada.');
      onEventUpdated();
    }
  };

  const buildInput = (reg: RegistrationWithAttendee) => ({
    eventName: event.name,
    startsAt: event.starts_at,
    location: event.location,
    organizerName: branding?.organizer_display_name ?? null,
    primaryColor: branding?.primary_color || '#0B2D5B',
    secondaryColor: branding?.secondary_color || '#0077C8',
    signerName: signerName || null,
    signerTitle: signerTitle || null,
    registrationCode: reg.registration_code,
    category: reg.category || 'General',
    attendee: reg.attendees,
  });

  const primary = branding?.primary_color || '#0B2D5B';
  const secondary = branding?.secondary_color || '#0077C8';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-1">
          <CardHeader>
            <h3 className="text-base font-semibold text-slate-900">
              Configuración de Diplomas y Carnets
            </h3>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveConfig} className="space-y-4">
              <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Habilitar generación después de confirmar ingreso
              </label>

              <Input
                label="Mínimo de ingresos verificados"
                type="number"
                min={1}
                value={minCheckins}
                onChange={(e) => setMinCheckins(Number(e.target.value))}
              />

              <Input
                label="Nombre del firmante (Diploma)"
                placeholder="Dra. Laura Gómez"
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
              />

              <Input
                label="Cargo del firmante"
                placeholder="Directora Académica"
                value={signerTitle}
                onChange={(e) => setSignerTitle(e.target.value)}
              />

              {feedback && (
                <p className="text-xs text-blue-700 bg-blue-50 p-2.5 rounded-xl border border-blue-200">
                  {feedback}
                </p>
              )}

              <Button type="submit" loading={saving} className="w-full">
                <Save className="h-4 w-4" />
                Guardar Configuración
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Plantillas Predeterminadas (Vista Previa) */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Plantillas Predeterminadas
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Vista previa automática con el branding de tu evento.
              </p>
            </div>
            <div className="flex gap-1.5 bg-slate-100 p-1 rounded-xl self-start">
              <button
                type="button"
                onClick={() => setPreviewMode('diploma')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer transition-colors ${
                  previewMode === 'diploma'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Diploma de Asistencia
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('carnet')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer transition-colors ${
                  previewMode === 'carnet'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Carnet Confirmado
              </button>
            </div>
          </CardHeader>
          <CardContent className="flex justify-center bg-slate-50/70 py-6">
            {previewMode === 'diploma' ? (
              <div
                className="w-full max-w-lg bg-white p-6 rounded-xl shadow-xs text-center space-y-2.5"
                style={{ border: `4px solid ${primary}`, outline: `1px solid ${secondary}`, outlineOffset: '-8px' }}
              >
                <p className="text-[11px] font-bold uppercase tracking-widest" style={{ color: primary }}>
                  {branding?.organizer_display_name || 'ORGANIZACIÓN'}
                </p>
                <h4 className="text-xl font-bold tracking-tight" style={{ color: primary }}>
                  DIPLOMA DE ASISTENCIA
                </h4>
                <p className="text-xs text-slate-500">Se otorga el presente reconocimiento a:</p>
                <p className="text-lg font-bold" style={{ color: primary }}>
                  Nombre del Asistente Confirmado
                </p>
                <p className="text-xs text-slate-600">
                  Por su participación presencial confirmada en{' '}
                  <span className="font-semibold" style={{ color: secondary }}>
                    {event.name}
                  </span>
                </p>
                <p className="text-[11px] text-slate-400">{formatDateOnly(event.starts_at)}</p>
                <div className="pt-3">
                  <div className="w-40 mx-auto border-t border-slate-300 pt-1">
                    <p className="text-[11px] font-semibold text-slate-800">
                      {signerName || 'Dirección del Evento'}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {signerTitle || 'Organización Responsable'}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="w-60 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden text-center">
                <div className="p-4 text-white" style={{ backgroundColor: primary }}>
                  <div className="w-10 h-1.5 bg-white/80 rounded-full mx-auto mb-2" />
                  <p className="text-[10px] uppercase tracking-wider text-white/80">
                    {branding?.organizer_display_name || 'ORGANIZACIÓN'}
                  </p>
                  <p className="text-xs font-bold mt-0.5 line-clamp-2">{event.name}</p>
                </div>
                <div className="p-4 space-y-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                    <BadgeCheck className="h-3 w-3" />
                    ASISTENTE CONFIRMADO
                  </span>
                  <p className="text-sm font-bold text-slate-900">Nombre del Asistente</p>
                  <p className="text-[11px]" style={{ color: secondary }}>
                    Cargo · Empresa
                  </p>
                  <div className="h-16 w-16 mx-auto bg-slate-100 border border-slate-200 rounded-lg flex items-center justify-center text-[10px] text-slate-400 font-mono">
                    QR ID
                  </div>
                  <p className="text-[10px] text-slate-400 font-mono">REG-2026-XXXXXX</p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Lista de asistentes confirmados */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Asistentes Confirmados Elegibles ({eligibleRegs.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Solo los asistentes escaneados y confirmados en puerta pueden generar Diploma o Carnet PDF.
            </p>
          </div>
          <Badge className={enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}>
            {enabled ? 'Emisión Activa' : 'Deshabilitado'}
          </Badge>
        </CardHeader>
        <CardContent className="divide-y divide-slate-100">
          {eligibleRegs.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <Award className="h-9 w-9 text-slate-300 mx-auto" />
              <p className="text-sm text-slate-500">
                Aún no hay asistentes confirmados por escaneo QR en este evento.
              </p>
            </div>
          ) : (
            eligibleRegs.map((reg) => (
              <div key={reg.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {reg.attendees.first_name} {reg.attendees.last_name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {reg.attendees.document_type} {reg.attendees.document_number} · {reg.registration_code}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!enabled}
                    onClick={() => generateDiplomaPdf(buildInput(reg))}
                  >
                    <Award className="h-3.5 w-3.5" />
                    Diploma PDF
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!enabled}
                    onClick={() => generateCarnetPdf(buildInput(reg))}
                  >
                    <IdCard className="h-3.5 w-3.5" />
                    Carnet PDF
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
