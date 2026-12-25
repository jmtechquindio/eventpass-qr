import ExcelJS from 'exceljs';
import type { RegistrationWithAttendee } from '@/types/domain';
import { formatDateTime } from '@/utils/format';

export interface ParsedImportRow {
  rowNumber: number;
  first_name: string;
  last_name: string;
  document_type: string;
  document_number: string;
  email: string;
  phone?: string;
  company?: string;
  job_title?: string;
  city?: string;
  error?: string;
}

export async function parseAttendeeSpreadsheet(file: File): Promise<ParsedImportRow[]> {
  const buffer = await file.arrayBuffer();
  const rows: ParsedImportRow[] = [];

  if (file.name.toLowerCase().endsWith('.csv')) {
    const text = new TextDecoder().decode(buffer);
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return [];
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim());
      const record: Record<string, string> = {};
      headers.forEach((h, idx) => {
        record[h] = cols[idx] || '';
      });
      rows.push(normalizeImportRow(i + 1, record));
    }
    return rows;
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];

  const headers: string[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) {
      row.eachCell((cell, colNumber) => {
        headers[colNumber] = String(cell.value || '').trim().toLowerCase();
      });
      return;
    }
    const record: Record<string, string> = {};
    row.eachCell((cell, colNumber) => {
      const key = headers[colNumber];
      if (key) record[key] = String(cell.value || '').trim();
    });
    if (Object.values(record).some(Boolean)) {
      rows.push(normalizeImportRow(rowNumber, record));
    }
  });

  return rows;
}

function normalizeImportRow(rowNumber: number, raw: Record<string, string>): ParsedImportRow {
  const first_name = raw['nombres'] || raw['first_name'] || raw['nombre'] || '';
  const last_name = raw['apellidos'] || raw['last_name'] || raw['apellido'] || '';
  const document_type = raw['tipo_documento'] || raw['document_type'] || 'CC';
  const document_number = raw['documento'] || raw['numero_documento'] || raw['document_number'] || '';
  const email = raw['correo'] || raw['email'] || raw['correo_electronico'] || '';
  const phone = raw['telefono'] || raw['phone'] || raw['celular'] || '';
  const company = raw['empresa'] || raw['company'] || raw['institucion'] || '';
  const job_title = raw['cargo'] || raw['job_title'] || '';
  const city = raw['ciudad'] || raw['city'] || '';

  let error: string | undefined;
  if (!first_name || !last_name) error = 'Falta nombre o apellido';
  else if (!document_number) error = 'Falta número de documento';
  else if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) error = 'Correo inválido';

  return {
    rowNumber,
    first_name,
    last_name,
    document_type,
    document_number,
    email,
    phone,
    company,
    job_title,
    city,
    error,
  };
}

export async function exportRegistrationsToExcel(
  registrations: RegistrationWithAttendee[],
  fileName: string
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Asistentes');

  sheet.columns = [
    { header: 'Código', key: 'code', width: 18 },
    { header: 'Categoría', key: 'category', width: 14 },
    { header: 'Nombres', key: 'first_name', width: 20 },
    { header: 'Apellidos', key: 'last_name', width: 20 },
    { header: 'Tipo Doc', key: 'doc_type', width: 12 },
    { header: 'Número Doc', key: 'doc_num', width: 18 },
    { header: 'Correo', key: 'email', width: 28 },
    { header: 'Teléfono', key: 'phone', width: 16 },
    { header: 'Empresa / Institución', key: 'company', width: 24 },
    { header: 'Cargo', key: 'job_title', width: 20 },
    { header: 'Ciudad', key: 'city', width: 16 },
    { header: 'Estado Inscripción', key: 'status', width: 16 },
    { header: 'Ingreso Registrado', key: 'checked_in_at', width: 22 },
  ];

  sheet.getRow(1).font = { bold: true };

  for (const r of registrations) {
    sheet.addRow({
      code: r.registration_code,
      category: r.category || 'General',
      first_name: r.attendees.first_name,
      last_name: r.attendees.last_name,
      doc_type: r.attendees.document_type,
      doc_num: r.attendees.document_number,
      email: r.attendees.email,
      phone: r.attendees.phone || '',
      company: r.attendees.company || '',
      job_title: r.attendees.job_title || '',
      city: r.attendees.city || '',
      status: r.status,
      checked_in_at: r.checked_in_at ? formatDateTime(r.checked_in_at) : 'Pendiente',
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportRegistrationsToCsv(
  registrations: RegistrationWithAttendee[],
  fileName: string
): void {
  const headers = [
    'Codigo',
    'Categoria',
    'Nombres',
    'Apellidos',
    'TipoDoc',
    'NumeroDoc',
    'Correo',
    'Telefono',
    'Empresa',
    'Cargo',
    'Ciudad',
    'Estado',
    'Ingreso',
  ];
  const lines = [headers.join(',')];
  for (const r of registrations) {
    const row = [
      r.registration_code,
      r.category || 'General',
      r.attendees.first_name,
      r.attendees.last_name,
      r.attendees.document_type,
      r.attendees.document_number,
      r.attendees.email,
      r.attendees.phone || '',
      r.attendees.company || '',
      r.attendees.job_title || '',
      r.attendees.city || '',
      r.status,
      r.checked_in_at ? formatDateTime(r.checked_in_at) : 'Pendiente',
    ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
    lines.push(row.join(','));
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
