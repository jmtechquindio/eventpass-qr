import { QRCodeSVG } from 'qrcode.react';
import QRCodeLib from 'qrcode';
import { jsPDF } from 'jspdf';
import { motion } from 'motion/react';
import { CalendarDays, CheckCircle2, Download, FileText, MapPin } from 'lucide-react';
import type { EventBranding, EventRecord } from '@/types/domain';
import { formatDateOnly, getCategoryStyle } from '@/utils/format';
import { Button } from '@/components/ui/Button';

interface Props {
  event: Pick<EventRecord, 'name' | 'starts_at' | 'schedule_text' | 'location'>;
  branding: Pick<
    EventBranding,
    'organizer_display_name' | 'logo_url' | 'primary_color' | 'secondary_color' | 'access_instructions'
  >;
  registrationCode: string;
  category?: string;
  qrToken: string;
  attendee: {
    first_name: string;
    last_name: string;
    document_type: string;
    document_number: string;
    company?: string | null;
  };
}

export function DigitalAccreditation({
  event,
  branding,
  registrationCode,
  category = 'General',
  qrToken,
  attendee,
}: Props) {
  const fullName = `${attendee.first_name} ${attendee.last_name}`;

  const downloadQrPng = async () => {
    const dataUrl = await QRCodeLib.toDataURL(qrToken, {
      width: 600,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    });
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `qr-${registrationCode}.png`;
    a.click();
  };

  const downloadAccreditationPdf = async () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
    const qrDataUrl = await QRCodeLib.toDataURL(qrToken, { width: 500, margin: 1 });

    // Header band
    doc.setFillColor(branding.primary_color || '#0F172A');
    doc.rect(0, 0, 148, 36, 'F');

    doc.setTextColor('#FFFFFF');
    doc.setFontSize(9);
    doc.text((branding.organizer_display_name || 'ORGANIZADOR').toUpperCase(), 14, 13);
    doc.setFontSize(14);
    doc.text(event.name, 14, 23, { maxWidth: 120 });

    // Attendee details
    doc.setTextColor('#0F172A');
    doc.setFontSize(16);
    doc.text(fullName, 74, 52, { align: 'center', maxWidth: 124 });

    doc.setFontSize(10);
    doc.setTextColor('#475569');
    if (attendee.company) {
      doc.text(attendee.company, 74, 59, { align: 'center', maxWidth: 124 });
    }
    doc.text(`${attendee.document_type}: ${attendee.document_number}`, 74, 66, { align: 'center' });

    // QR Image
    doc.addImage(qrDataUrl, 'PNG', 44, 74, 60, 60);

    // Registration code & category
    doc.setFontSize(11);
    doc.setTextColor('#0F172A');
    doc.text(`Código: ${registrationCode} · Categoría: ${category.toUpperCase()}`, 74, 142, { align: 'center' });

    // Event date & location
    doc.setFontSize(9);
    doc.setTextColor('#475569');
    doc.text(`Fecha: ${formatDateOnly(event.starts_at)}`, 14, 158);
    if (event.location) {
      doc.text(`Lugar: ${event.location}`, 14, 164, { maxWidth: 120 });
    }

    if (branding.access_instructions) {
      doc.setFontSize(8);
      doc.setTextColor('#64748B');
      doc.text(branding.access_instructions, 14, 176, { maxWidth: 120 });
    }

    doc.save(`acreditacion-${registrationCode}.pdf`);
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="max-w-md mx-auto bg-white rounded-3xl shadow-lg border border-slate-200 overflow-hidden"
    >
      {/* Header */}
      <div
        className="p-6 text-white space-y-2"
        style={{ backgroundColor: branding.primary_color }}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider opacity-80">
            {branding.organizer_display_name || 'Acreditación Digital'}
          </span>
          <span className="inline-flex items-center gap-1 text-xs bg-white/15 px-2.5 py-1 rounded-full">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Confirmado
          </span>
        </div>
        <div className="flex items-center gap-3 pt-1">
          {branding.logo_url && (
            <img
              src={branding.logo_url}
              alt="Logo"
              className="h-11 w-11 rounded-xl object-contain bg-white p-1 shrink-0"
            />
          )}
          <h2 className="text-xl font-bold leading-snug">{event.name}</h2>
        </div>
      </div>

      {/* Body */}
      <div className="p-6 space-y-5 text-center">
        <div>
          <span
            className={`inline-block text-[11px] font-bold uppercase tracking-wider px-3 py-0.5 rounded-full border mb-2 ${
              getCategoryStyle(category).badge
            }`}
          >
            {category}
          </span>
          <h3 className="text-xl font-bold text-slate-900">{fullName}</h3>
          {attendee.company && (
            <p className="text-sm font-medium text-slate-600 mt-0.5">{attendee.company}</p>
          )}
          <p className="text-xs text-slate-500 mt-1">
            {attendee.document_type} {attendee.document_number}
          </p>
        </div>

        {/* QR Container */}
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.15 }}
          className="inline-flex flex-col items-center p-4 bg-white border-2 border-slate-100 rounded-2xl shadow-xs"
        >
          <QRCodeSVG value={qrToken} size={196} level="M" includeMargin={false} />
          <span className="mt-3 text-xs font-mono font-semibold tracking-wider text-slate-700 bg-slate-100 px-3 py-1 rounded-full">
            {registrationCode}
          </span>
        </motion.div>

        <div className="text-left bg-slate-50 rounded-2xl p-4 space-y-2 text-xs text-slate-600 border border-slate-100">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-slate-400 shrink-0" />
            <span>
              {formatDateOnly(event.starts_at)}
              {event.schedule_text ? ` · ${event.schedule_text}` : ''}
            </span>
          </div>
          {event.location && (
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-slate-400 shrink-0" />
              <span>{event.location}</span>
            </div>
          )}
          {branding.access_instructions && (
            <p className="pt-2 border-t border-slate-200/70 text-[11px] text-slate-500 leading-relaxed">
              {branding.access_instructions}
            </p>
          )}
        </div>

        {/* Actions */}
        <div className="grid grid-cols-2 gap-3 pt-1">
          <Button type="button" variant="outline" onClick={downloadQrPng}>
            <Download className="h-4 w-4" />
            QR (PNG)
          </Button>
          <Button
            type="button"
            onClick={downloadAccreditationPdf}
            style={{ backgroundColor: branding.secondary_color }}
          >
            <FileText className="h-4 w-4" />
            Pase (PDF)
          </Button>
        </div>
      </div>
    </motion.div>
  );
}
