import { useEffect, useState } from 'react';
import {
  Award,
  BadgeCheck,
  IdCard,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { supabase } from '@/services/supabase';
import type {
  EventBranding,
  EventRecord,
  RegistrationWithAttendee,
  TemplateTextLayout,
} from '@/types/domain';
import {
  generateCarnetPdf,
  generateDiplomaPdf,
} from '@/modules/certificates/pdfTemplates';
import { validateAndPrepareImageUpload } from '@/utils/sanitizeSvg';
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

const DEFAULT_DIPLOMA_LAYOUT: TemplateTextLayout = {
  nameY: 52,
  docY: 60,
  nameSize: 24,
  docSize: 13,
  textColor: '#0B2D5B',
};

const DEFAULT_CARNET_LAYOUT: TemplateTextLayout = {
  nameY: 54,
  docY: 63,
  nameSize: 14,
  docSize: 10,
  textColor: '#0B2D5B',
  showQr: true,
};

export function EventCertificatesTab({ event, branding, onEventUpdated }: Props) {
  const [attendanceOnly, setAttendanceOnly] = useState(Boolean(event.attendance_only));
  const [diplomaEnabled, setDiplomaEnabled] = useState(
    Boolean(event.diploma_enabled ?? event.certificate_enabled)
  );
  const [carnetEnabled, setCarnetEnabled] = useState(
    Boolean(event.carnet_enabled ?? event.certificate_enabled)
  );
  const enabled = !attendanceOnly && (diplomaEnabled || carnetEnabled);
  const [minCheckins, setMinCheckins] = useState(event.certificate_min_checkins || 1);
  const [signerName, setSignerName] = useState(event.certificate_signer_name || '');
  const [signerTitle, setSignerTitle] = useState(event.certificate_signer_title || '');
  const [diplomaUrl, setDiplomaUrl] = useState<string | null>(event.diploma_template_url ?? null);
  const [carnetUrl, setCarnetUrl] = useState<string | null>(event.carnet_template_url ?? null);
  const [diplomaLayout, setDiplomaLayout] = useState<TemplateTextLayout>(
    event.diploma_layout || DEFAULT_DIPLOMA_LAYOUT
  );
  const [carnetLayout, setCarnetLayout] = useState<TemplateTextLayout>(
    event.carnet_layout || DEFAULT_CARNET_LAYOUT
  );

  const [previewMode, setPreviewMode] = useState<'diploma' | 'carnet'>('diploma');
  const [uploading, setUploading] = useState<'diploma' | 'carnet' | null>(null);
  const [saving, setSaving] = useState(false);
  const [batchLoading, setBatchLoading] = useState<'diploma' | 'carnet' | null>(null);
  const [eligibleRegs, setEligibleRegs] = useState<RegistrationWithAttendee[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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

  const handleUploadTemplate = async (
    kind: 'diploma' | 'carnet',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !supabase) return;
    if (file.type === 'image/svg+xml') {
      setFeedback({ type: 'err', text: 'Para plantillas de PDF usa formato PNG, JPG o WEBP.' });
      return;
    }
    setUploading(kind);
    setFeedback(null);
    try {
      const { fileToUpload, contentType, extension } = await validateAndPrepareImageUpload(
        file,
        5 * 1024 * 1024
      );
      const path = `${event.organization_id}/${event.id}/template-${kind}-${Date.now()}.${extension}`;
      const { error: upErr } = await supabase.storage
        .from('event-assets')
        .upload(path, fileToUpload, { contentType, upsert: true });
      if (upErr) throw upErr;

      const { data: pub } = supabase.storage.from('event-assets').getPublicUrl(path);
      const col = kind === 'diploma' ? 'diploma_template_url' : 'carnet_template_url';
      const { error: dbErr } = await supabase
        .from('events')
        .update({ [col]: pub.publicUrl })
        .eq('id', event.id);
      if (dbErr) throw dbErr;

      if (kind === 'diploma') setDiplomaUrl(pub.publicUrl);
      else setCarnetUrl(pub.publicUrl);
      setPreviewMode(kind);
      setFeedback({
        type: 'ok',
        text: `Formato de ${kind === 'diploma' ? 'Diploma' : 'Carnet'} cargado. Ajusta la posición de Nombre y Cédula si lo necesitas.`,
      });
      onEventUpdated();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error subiendo formato',
      });
    } finally {
      setUploading(null);
    }
  };

  const handleRemoveTemplate = async (kind: 'diploma' | 'carnet') => {
    if (!supabase) return;
    const col = kind === 'diploma' ? 'diploma_template_url' : 'carnet_template_url';
    await supabase.from('events').update({ [col]: null }).eq('id', event.id);
    if (kind === 'diploma') setDiplomaUrl(null);
    else setCarnetUrl(null);
    onEventUpdated();
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setSaving(true);
    setFeedback(null);

    const { error } = await supabase
      .from('events')
      .update({
        attendance_only: attendanceOnly,
        diploma_enabled: attendanceOnly ? false : diplomaEnabled,
        carnet_enabled: attendanceOnly ? false : carnetEnabled,
        certificate_enabled: !attendanceOnly && (diplomaEnabled || carnetEnabled),
        certificate_min_checkins: minCheckins,
        certificate_signer_name: signerName || null,
        certificate_signer_title: signerTitle || null,
        diploma_layout: diplomaLayout,
        carnet_layout: carnetLayout,
      })
      .eq('id', event.id);

    setSaving(false);
    if (error) {
      setFeedback({ type: 'err', text: error.message });
    } else {
      setFeedback({ type: 'ok', text: 'Configuración de diplomas y carnets guardada.' });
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
    diplomaTemplateUrl: diplomaUrl,
    carnetTemplateUrl: carnetUrl,
    diplomaLayout,
    carnetLayout,
    attendee: reg.attendees,
  });

  const handleBatchGenerate = async (kind: 'diploma' | 'carnet') => {
    if (eligibleRegs.length === 0) return;
    setBatchLoading(kind);
    try {
      for (const reg of eligibleRegs) {
        if (kind === 'diploma') await generateDiplomaPdf(buildInput(reg));
        else await generateCarnetPdf(buildInput(reg));
      }
    } finally {
      setBatchLoading(null);
    }
  };

  const activeLayout = previewMode === 'diploma' ? diplomaLayout : carnetLayout;
  const setActiveLayout = (patch: Partial<TemplateTextLayout>) => {
    if (previewMode === 'diploma') {
      setDiplomaLayout((prev) => ({ ...prev, ...patch }));
    } else {
      setCarnetLayout((prev) => ({ ...prev, ...patch }));
    }
  };

  const primary = branding?.primary_color || '#0B2D5B';
  const secondary = branding?.secondary_color || '#0077C8';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Configuración + Subida de Formatos */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <h3 className="text-base font-semibold text-slate-900">
              Formatos de Diploma y Carnet
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Sube tu propio diseño (PNG/JPG) y el sistema colocará automáticamente el Nombre y la Cédula.
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveConfig} className="space-y-4">
              <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={attendanceOnly}
                    onChange={(e) => setAttendanceOnly(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Solo tomar asistencia (desactiva diploma y carnet)
                </label>

                {!attendanceOnly && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={diplomaEnabled}
                        onChange={(e) => setDiplomaEnabled(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      Emitir Diploma / Certificado
                    </label>
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={carnetEnabled}
                        onChange={(e) => setCarnetEnabled(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      Emitir Carnet PDF
                    </label>
                  </div>
                )}
              </div>

              {/* Upload buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 space-y-2">
                  <span className="text-xs font-semibold text-slate-700 block">
                    Formato Diploma (A4)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <label className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      {uploading === 'diploma' ? 'Subiendo...' : diplomaUrl ? 'Cambiar' : 'Subir PNG/JPG'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => handleUploadTemplate('diploma', e)}
                      />
                    </label>
                    {diplomaUrl && (
                      <button
                        type="button"
                        onClick={() => handleRemoveTemplate('diploma')}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        title="Usar plantilla predeterminada"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 space-y-2">
                  <span className="text-xs font-semibold text-slate-700 block">
                    Formato Carnet (90×130)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <label className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      {uploading === 'carnet' ? 'Subiendo...' : carnetUrl ? 'Cambiar' : 'Subir PNG/JPG'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => handleUploadTemplate('carnet', e)}
                      />
                    </label>
                    {carnetUrl && (
                      <button
                        type="button"
                        onClick={() => handleRemoveTemplate('carnet')}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        title="Usar plantilla predeterminada"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Placement controls when custom template is used */}
              {((previewMode === 'diploma' && diplomaUrl) ||
                (previewMode === 'carnet' && carnetUrl)) && (
                <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200/70 space-y-3">
                  <p className="text-xs font-semibold text-[#0B2D5B]">
                    Posición de Nombre y Cédula ({previewMode === 'diploma' ? 'Diploma' : 'Carnet'})
                  </p>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <label className="space-y-1">
                      <span>Altura Nombre ({activeLayout.nameY}%)</span>
                      <input
                        type="range"
                        min={15}
                        max={85}
                        value={activeLayout.nameY}
                        onChange={(e) => setActiveLayout({ nameY: Number(e.target.value) })}
                        className="w-full"
                      />
                    </label>
                    <label className="space-y-1">
                      <span>Altura Cédula ({activeLayout.docY}%)</span>
                      <input
                        type="range"
                        min={20}
                        max={92}
                        value={activeLayout.docY}
                        onChange={(e) => setActiveLayout({ docY: Number(e.target.value) })}
                        className="w-full"
                      />
                    </label>
                    <label className="space-y-1">
                      <span>Tamaño Nombre (pt)</span>
                      <input
                        type="number"
                        min={8}
                        max={48}
                        value={activeLayout.nameSize}
                        onChange={(e) => setActiveLayout({ nameSize: Number(e.target.value) })}
                        className="w-full h-8 px-2 bg-white border border-slate-300 rounded-lg"
                      />
                    </label>
                    <label className="space-y-1">
                      <span>Color de Texto</span>
                      <input
                        type="color"
                        value={activeLayout.textColor}
                        onChange={(e) => setActiveLayout({ textColor: e.target.value })}
                        className="w-full h-8 p-0.5 bg-white border border-slate-300 rounded-lg cursor-pointer"
                      />
                    </label>
                  </div>
                  {previewMode === 'carnet' && (
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeLayout.showQr !== false}
                        onChange={(e) => setActiveLayout({ showQr: e.target.checked })}
                      />
                      Incluir QR de verificación en el carnet
                    </label>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Firmante (predeterminado)"
                  placeholder="Dra. Laura Gómez"
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                />
                <Input
                  label="Cargo del firmante"
                  placeholder="Directora"
                  value={signerTitle}
                  onChange={(e) => setSignerTitle(e.target.value)}
                />
              </div>

              <Input
                label="Mínimo de ingresos verificados"
                type="number"
                min={1}
                value={minCheckins}
                onChange={(e) => setMinCheckins(Number(e.target.value))}
              />

              {feedback && (
                <p
                  className={`text-xs p-2.5 rounded-xl border ${
                    feedback.type === 'ok'
                      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                      : 'text-rose-700 bg-rose-50 border-rose-200'
                  }`}
                >
                  {feedback.text}
                </p>
              )}

              <Button type="submit" loading={saving} className="w-full">
                <Save className="h-4 w-4" />
                Guardar Configuración
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Vista Previa */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Vista Previa de Impresión
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {previewMode === 'diploma'
                  ? diplomaUrl
                    ? 'Formato personalizado cargado (solo se estampa Nombre y Cédula).'
                    : 'Plantilla predeterminada del sistema.'
                  : carnetUrl
                  ? 'Formato personalizado cargado (solo se estampa Nombre y Cédula).'
                  : 'Plantilla predeterminada del sistema.'}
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
                Diploma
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
                Carnet
              </button>
            </div>
          </CardHeader>
          <CardContent className="flex justify-center bg-slate-50/70 py-6">
            {previewMode === 'diploma' ? (
              diplomaUrl ? (
                <div className="relative w-full max-w-lg aspect-[297/210] rounded-xl overflow-hidden border border-slate-200 shadow-xs bg-white">
                  <img
                    src={diplomaUrl}
                    alt="Formato Diploma"
                    className="w-full h-full object-fill"
                  />
                  <div
                    className="absolute inset-x-4 text-center font-bold -translate-y-1/2 pointer-events-none"
                    style={{
                      top: `${diplomaLayout.nameY}%`,
                      color: diplomaLayout.textColor,
                      fontSize: `${Math.max(12, Math.round(diplomaLayout.nameSize * 0.75))}px`,
                    }}
                  >
                    Nombre Completo Asistente
                  </div>
                  <div
                    className="absolute inset-x-4 text-center font-medium -translate-y-1/2 pointer-events-none"
                    style={{
                      top: `${diplomaLayout.docY}%`,
                      color: diplomaLayout.textColor,
                      fontSize: `${Math.max(10, Math.round(diplomaLayout.docSize * 0.85))}px`,
                    }}
                  >
                    CC 1094555666
                  </div>
                </div>
              ) : (
                <div
                  className="w-full max-w-lg bg-white p-6 rounded-xl shadow-xs text-center space-y-2.5"
                  style={{
                    border: `4px solid ${primary}`,
                    outline: `1px solid ${secondary}`,
                    outlineOffset: '-8px',
                  }}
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
              )
            ) : carnetUrl ? (
              <div className="relative w-60 aspect-[90/130] rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-white">
                <img src={carnetUrl} alt="Formato Carnet" className="w-full h-full object-fill" />
                <div
                  className="absolute inset-x-3 text-center font-bold -translate-y-1/2 pointer-events-none"
                  style={{
                    top: `${carnetLayout.nameY}%`,
                    color: carnetLayout.textColor,
                    fontSize: `${Math.max(11, carnetLayout.nameSize)}px`,
                  }}
                >
                  Nombre Completo
                </div>
                <div
                  className="absolute inset-x-3 text-center font-medium -translate-y-1/2 pointer-events-none"
                  style={{
                    top: `${carnetLayout.docY}%`,
                    color: carnetLayout.textColor,
                    fontSize: `${Math.max(9, carnetLayout.docSize)}px`,
                  }}
                >
                  CC 1094555666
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

      {/* Lista de asistentes confirmados + Orden de generación masiva */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Asistentes Confirmados Elegibles ({eligibleRegs.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Da la orden para generar Diplomas o Carnets con el Nombre y Cédula de los asistentes confirmados.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}>
              {attendanceOnly ? 'Solo Asistencia' : enabled ? 'Emisión Activa' : 'Deshabilitado'}
            </Badge>
            {eligibleRegs.length > 0 && enabled && (
              <>
                {diplomaEnabled && (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={batchLoading === 'diploma'}
                    onClick={() => handleBatchGenerate('diploma')}
                  >
                    <Award className="h-3.5 w-3.5" />
                    Generar Todos los Diplomas
                  </Button>
                )}
                {carnetEnabled && (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={batchLoading === 'carnet'}
                    onClick={() => handleBatchGenerate('carnet')}
                  >
                    <IdCard className="h-3.5 w-3.5" />
                    Generar Todos los Carnets
                  </Button>
                )}
              </>
            )}
          </div>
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
                  {(!attendanceOnly && diplomaEnabled) && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => generateDiplomaPdf(buildInput(reg))}
                    >
                      <Award className="h-3.5 w-3.5" />
                      Generar Diploma
                    </Button>
                  )}
                  {(!attendanceOnly && carnetEnabled) && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => generateCarnetPdf(buildInput(reg))}
                    >
                      <IdCard className="h-3.5 w-3.5" />
                      Generar Carnet
                    </Button>
                  )}
                  {!enabled && (
                    <span className="text-xs text-slate-400 italic">
                      Solo registro de asistencia
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
