import { jsPDF } from 'jspdf';
import QRCodeLib from 'qrcode';
import { formatDateOnly, getCategoryStyle } from '@/utils/format';

export interface CertificateTemplateInput {
  eventName: string;
  startsAt: string;
  location: string | null;
  organizerName: string | null;
  primaryColor: string;
  secondaryColor: string;
  signerName: string | null;
  signerTitle: string | null;
  registrationCode: string;
  category?: string | null;
  attendee: {
    first_name: string;
    last_name: string;
    document_type: string;
    document_number: string;
    company?: string | null;
    job_title?: string | null;
  };
}

/**
 * Plantilla predeterminada de Diploma de Asistencia (A4 horizontal).
 */
export function generateDiplomaPdf(input: CertificateTemplateInput): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const primary = input.primaryColor || '#0B2D5B';
  const secondary = input.secondaryColor || '#0077C8';

  // Marco exterior e interior
  doc.setDrawColor(primary);
  doc.setLineWidth(2.2);
  doc.rect(12, 12, 273, 186);
  doc.setDrawColor(secondary);
  doc.setLineWidth(0.6);
  doc.rect(16, 16, 265, 178);

  // Encabezado organizador
  doc.setTextColor(primary);
  doc.setFontSize(13);
  doc.text((input.organizerName || 'ORGANIZACIÓN').toUpperCase(), 148.5, 36, {
    align: 'center',
  });

  // Título Diploma
  doc.setFontSize(28);
  doc.text('DIPLOMA DE ASISTENCIA', 148.5, 56, { align: 'center' });

  doc.setTextColor('#475569');
  doc.setFontSize(12);
  doc.text('Se otorga el presente reconocimiento a:', 148.5, 74, { align: 'center' });

  // Nombre del asistente
  doc.setTextColor(primary);
  doc.setFontSize(24);
  doc.text(`${input.attendee.first_name} ${input.attendee.last_name}`, 148.5, 92, {
    align: 'center',
  });

  doc.setTextColor('#64748B');
  doc.setFontSize(11);
  doc.text(
    `${input.attendee.document_type} ${input.attendee.document_number}${
      input.attendee.company ? ` · ${input.attendee.company}` : ''
    }`,
    148.5,
    102,
    { align: 'center' }
  );

  doc.setTextColor('#334155');
  doc.setFontSize(13);
  doc.text('Por su participación presencial confirmada en el evento:', 148.5, 118, {
    align: 'center',
  });

  doc.setTextColor(secondary);
  doc.setFontSize(18);
  doc.text(input.eventName, 148.5, 130, { align: 'center' });

  doc.setTextColor('#475569');
  doc.setFontSize(11);
  doc.text(
    `Realizado el ${formatDateOnly(input.startsAt)}${input.location ? ` en ${input.location}` : ''}`,
    148.5,
    142,
    { align: 'center' }
  );

  // Firma
  doc.setDrawColor('#94A3B8');
  doc.line(105, 168, 192, 168);
  doc.setTextColor('#0F172A');
  doc.setFontSize(11);
  doc.text(input.signerName || 'Dirección del Evento', 148.5, 174, { align: 'center' });
  doc.setTextColor('#64748B');
  doc.setFontSize(9);
  doc.text(input.signerTitle || 'Organización Responsable', 148.5, 179, { align: 'center' });

  // Pie de validación
  doc.setFontSize(8);
  doc.text(`ID de validación: ${input.registrationCode} · Asistencia confirmada`, 22, 188);

  doc.save(`diploma-${input.registrationCode}.pdf`);
}

/**
 * Plantilla predeterminada de Carnet de Asistente Confirmado (tarjeta vertical 90x130 mm).
 */
export async function generateCarnetPdf(input: CertificateTemplateInput): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [90, 130] });
  const primary = input.primaryColor || '#0B2D5B';
  const secondary = input.secondaryColor || '#0077C8';

  // Fondo blanco y borde
  doc.setFillColor('#FFFFFF');
  doc.rect(0, 0, 90, 130, 'F');
  doc.setDrawColor('#E2E8F0');
  doc.setLineWidth(0.5);
  doc.rect(3, 3, 84, 124);

  // Banda superior corporativa
  doc.setFillColor(primary);
  doc.rect(3, 3, 84, 28, 'F');

  // Ranura de escarapela
  doc.setFillColor('#FFFFFF');
  doc.roundedRect(36, 6, 18, 3, 1.5, 1.5, 'F');

  // Organizador y Evento
  doc.setTextColor('#CBD5E1');
  doc.setFontSize(7);
  doc.text((input.organizerName || 'ORGANIZACIÓN').toUpperCase(), 45, 15, { align: 'center' });

  doc.setTextColor('#FFFFFF');
  doc.setFontSize(10.5);
  const titleLines = doc.splitTextToSize(input.eventName, 76);
  doc.text(titleLines.slice(0, 2), 45, 21, { align: 'center' });

  // Insignia ASISTENTE CONFIRMADO + Categoría
  const catLabel = (input.category || 'General').toUpperCase();
  const catColor = getCategoryStyle(input.category).hex;
  doc.setFillColor('#DCFCE7');
  doc.roundedRect(8, 35, 48, 7, 3.5, 3.5, 'F');
  doc.setTextColor('#15803D');
  doc.setFontSize(7);
  doc.text('ASISTENTE CONFIRMADO', 32, 39.7, { align: 'center' });

  doc.setFillColor(catColor);
  doc.roundedRect(58, 35, 24, 7, 3.5, 3.5, 'F');
  doc.setTextColor('#FFFFFF');
  doc.setFontSize(7);
  doc.text(catLabel, 70, 39.7, { align: 'center' });

  // Nombre completo
  doc.setTextColor('#0F172A');
  doc.setFontSize(13);
  const fullName = `${input.attendee.first_name} ${input.attendee.last_name}`;
  const nameLines = doc.splitTextToSize(fullName, 76);
  doc.text(nameLines.slice(0, 2), 45, 50, { align: 'center' });

  // Cargo / Empresa
  doc.setTextColor(secondary);
  doc.setFontSize(8.5);
  if (input.attendee.job_title) {
    doc.text(input.attendee.job_title, 45, 59, { align: 'center' });
  }
  doc.setTextColor('#475569');
  doc.setFontSize(8.5);
  if (input.attendee.company) {
    doc.text(input.attendee.company, 45, 64, { align: 'center' });
  }

  doc.setFontSize(8);
  doc.setTextColor('#64748B');
  doc.text(`${input.attendee.document_type} ${input.attendee.document_number}`, 45, 70, {
    align: 'center',
  });

  // QR de verificación de carnet
  const qrDataUrl = await QRCodeLib.toDataURL(input.registrationCode, {
    width: 300,
    margin: 1,
    color: { dark: '#0B2D5B', light: '#FFFFFF' },
  });
  doc.addImage(qrDataUrl, 'PNG', 28, 75, 34, 34);

  // Código y fecha
  doc.setTextColor('#0F172A');
  doc.setFontSize(8);
  doc.text(input.registrationCode, 45, 114, { align: 'center' });

  doc.setTextColor('#64748B');
  doc.setFontSize(7);
  doc.text(
    `${formatDateOnly(input.startsAt)}${input.location ? ` · ${input.location}` : ''}`,
    45,
    120,
    { align: 'center' }
  );

  doc.save(`carnet-${input.registrationCode}.pdf`);
}
