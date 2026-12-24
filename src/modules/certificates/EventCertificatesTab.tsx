import { useEffect, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Award, Download, Save } from 'lucide-react';
import { supabase } from '@/services/supabase';
import type { EventBranding, EventRecord, RegistrationWithAttendee } from '@/types/domain';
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
  const [saving, setSaving] = useState(false);
  const [eligibleRegs, setEligibleRegs] = useState<RegistrationWithAttendee[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const loadEligible = async () => {
      if (!supabase) return;
      // Only attendees who actually checked in are eligible for attendance certificates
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
      setFeedback('Configuración de certificados guardada.');
      onEventUpdated();
    }
  };

  const generateCertificatePdf = (reg: RegistrationWithAttendee) => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const primary = branding?.primary_color || '#0F172A';
    const secondary = branding?.secondary_color || '#2563EB';

    // Border frame
    doc.setDrawColor(primary);
    doc.setLineWidth(2);
    doc.rect(12, 12, 273, 186);
    doc.setDrawColor(secondary);
    doc.setLineWidth(0.5);
    doc.rect(16, 16, 265, 178);

    // Header
    doc.setTextColor(primary);
    doc.setFontSize(13);
    doc.text(
      (branding?.organizer_display_name || 'ORGANIZACIÓN').toUpperCase(),
      148.5,
      36,
      { align: 'center' }
    );

    doc.setFontSize(28);
    doc.text('CERTIFICADO DE ASISTENCIA', 148.5, 56, { align: 'center' });

    doc.setTextColor('#475569');
    doc.setFontSize(12);
    doc.text('Se otorga el presente certificado a:', 148.5, 74, { align: 'center' });

    doc.setTextColor(primary);
    doc.setFontSize(24);
    doc.text(`${reg.attendees.first_name} ${reg.attendees.last_name}`, 148.5, 92, {
      align: 'center',
    });

    doc.setTextColor('#64748B');
    doc.setFontSize(11);
    doc.text(
      `${reg.attendees.document_type} ${reg.attendees.document_number}${
        reg.attendees.company ? ` · ${reg.attendees.company}` : ''
      }`,
      148.5,
      102,
      { align: 'center' }
    );

    doc.setTextColor('#334155');
    doc.setFontSize(13);
    doc.text(`Por su participación presencial verificada en el evento:`, 148.5, 118, {
      align: 'center',
    });

    doc.setTextColor(secondary);
    doc.setFontSize(18);
    doc.text(event.name, 148.5, 130, { align: 'center' });

    doc.setTextColor('#475569');
    doc.setFontSize(11);
    doc.text(
      `Realizado el ${formatDateOnly(event.starts_at)}${event.location ? ` en ${event.location}` : ''}`,
      148.5,
      142,
      { align: 'center' }
    );

    // Signature
    doc.setDrawColor('#94A3B8');
    doc.line(105, 168, 192, 168);
    doc.setTextColor('#0F172A');
    doc.setFontSize(11);
    doc.text(signerName || 'Dirección del Evento', 148.5, 174, { align: 'center' });
    doc.setTextColor('#64748B');
    doc.setFontSize(9);
    doc.text(signerTitle || 'Organización Responsable', 148.5, 179, { align: 'center' });

    // Validation ID
    doc.setFontSize(8);
    doc.text(`ID de validación: ${reg.registration_code} · Ingreso verificado`, 22, 188);

    doc.save(`certificado-${reg.registration_code}.pdf`);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <Card className="lg:col-span-1">
        <CardHeader>
          <h3 className="text-base font-semibold text-slate-900">Reglas de Emisión</h3>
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
              Habilitar certificados PDF
            </label>

            <Input
              label="Mínimo de ingresos verificados"
              type="number"
              min={1}
              value={minCheckins}
              onChange={(e) => setMinCheckins(Number(e.target.value))}
            />

            <Input
              label="Nombre del firmante"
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

      <Card className="lg:col-span-2">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Asistentes Elegibles ({eligibleRegs.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Solo los asistentes con ingreso verificado por QR o control manual pueden obtener certificado.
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
                Aún no hay asistentes con ingreso verificado en este evento.
              </p>
            </div>
          ) : (
            eligibleRegs.map((reg) => (
              <div key={reg.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {reg.attendees.first_name} {reg.attendees.last_name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {reg.attendees.document_type} {reg.attendees.document_number} · {reg.registration_code}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!enabled}
                  onClick={() => generateCertificatePdf(reg)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Descargar PDF
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
