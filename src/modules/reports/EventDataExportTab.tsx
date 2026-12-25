import { useEffect, useState } from 'react';
import ExcelJS from 'exceljs';
import {
  CheckCircle2,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  RefreshCw,
} from 'lucide-react';
import { supabase } from '@/services/supabase';
import type { EventRecord, RegistrationWithAttendee } from '@/types/domain';
import { formatDateTime } from '@/utils/format';
import { exportRegistrationsToCsv } from '@/modules/attendees/ImportExportUtils';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';

interface Props {
  event: EventRecord;
}

interface TableCounts {
  registrations: number;
  checkIns: number;
  fields: number;
  auditLogs: number;
  emails: number;
}

async function fetchAllPaginated<T>(
  queryBuilder: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const all: T[] = [];
  const step = 1000;
  let offset = 0;
  while (true) {
    const { data, error } = await queryBuilder(offset, offset + step - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < step) break;
    offset += step;
  }
  return all;
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function EventDataExportTab({ event }: Props) {
  const [counts, setCounts] = useState<TableCounts | null>(null);
  const [loadingCounts, setLoadingCounts] = useState(true);
  const [exporting, setExporting] = useState<'xlsx' | 'json' | 'checkins_csv' | 'regs_csv' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadCounts = async () => {
    if (!supabase) return;
    setLoadingCounts(true);
    const [regRes, ciRes, fldRes, audRes, mailRes] = await Promise.all([
      supabase.from('registrations').select('id', { count: 'exact', head: true }).eq('event_id', event.id),
      supabase.from('check_ins').select('id', { count: 'exact', head: true }).eq('event_id', event.id),
      supabase.from('registration_fields').select('id', { count: 'exact', head: true }).eq('event_id', event.id),
      supabase.from('audit_logs').select('id', { count: 'exact', head: true }).eq('event_id', event.id),
      supabase.from('email_notifications').select('id', { count: 'exact', head: true }).eq('event_id', event.id),
    ]);

    setCounts({
      registrations: regRes.count ?? 0,
      checkIns: ciRes.count ?? 0,
      fields: fldRes.count ?? 0,
      auditLogs: audRes.count ?? 0,
      emails: mailRes.count ?? 0,
    });
    setLoadingCounts(false);
  };

  useEffect(() => {
    loadCounts();
  }, [event.id]);

  const fetchFullEventDataset = async () => {
    if (!supabase) throw new Error('Supabase no configurado');
    const sb = supabase;

    const [brandingRes, fieldsRes, registrations, checkIns, auditLogs, emails] = await Promise.all([
      sb.from('event_branding').select('*').eq('event_id', event.id).maybeSingle(),
      sb.from('registration_fields').select('*').eq('event_id', event.id).order('sort_order', { ascending: true }),
      fetchAllPaginated<RegistrationWithAttendee>((from, to) =>
        sb
          .from('registrations')
          .select('*, attendees(*)')
          .eq('event_id', event.id)
          .order('created_at', { ascending: false })
          .range(from, to) as unknown as PromiseLike<{ data: RegistrationWithAttendee[] | null; error: { message: string } | null }>
      ),
      fetchAllPaginated<Record<string, unknown>>((from, to) =>
        sb
          .from('check_ins')
          .select('*')
          .eq('event_id', event.id)
          .order('created_at', { ascending: false })
          .range(from, to) as unknown as PromiseLike<{ data: Record<string, unknown>[] | null; error: { message: string } | null }>
      ),
      fetchAllPaginated<Record<string, unknown>>((from, to) =>
        sb
          .from('audit_logs')
          .select('*')
          .eq('event_id', event.id)
          .order('created_at', { ascending: false })
          .range(from, to) as unknown as PromiseLike<{ data: Record<string, unknown>[] | null; error: { message: string } | null }>
      ),
      fetchAllPaginated<Record<string, unknown>>((from, to) =>
        sb
          .from('email_notifications')
          .select('*')
          .eq('event_id', event.id)
          .order('created_at', { ascending: false })
          .range(from, to) as unknown as PromiseLike<{ data: Record<string, unknown>[] | null; error: { message: string } | null }>
      ),
    ]);

    return {
      exported_at: new Date().toISOString(),
      event,
      branding: brandingRes.data ?? null,
      registration_fields: fieldsRes.data ?? [],
      registrations,
      check_ins: checkIns,
      audit_logs: auditLogs,
      email_notifications: emails,
    };
  };

  const handleExportExcel = async () => {
    setExporting('xlsx');
    setFeedback(null);
    try {
      const ds = await fetchFullEventDataset();
      const wb = new ExcelJS.Workbook();
      wb.creator = 'KIRMA · EventPass QR';
      wb.created = new Date();

      // 1. Resumen del Evento
      const summary = wb.addWorksheet('Evento');
      summary.columns = [
        { header: 'Campo', key: 'k', width: 28 },
        { header: 'Valor', key: 'v', width: 60 },
      ];
      summary.getRow(1).font = { bold: true };
      const summaryRows = [
        ['ID Evento', ds.event.id],
        ['Nombre', ds.event.name],
        ['Slug', ds.event.slug],
        ['Estado', ds.event.status],
        ['Inicio', formatDateTime(ds.event.starts_at)],
        ['Fin', formatDateTime(ds.event.ends_at)],
        ['Ubicación', ds.event.location || ''],
        ['Capacidad Máxima', String(ds.event.max_capacity)],
        ['Total Inscripciones', String(ds.registrations.length)],
        ['Total Validaciones Check-In', String(ds.check_ins.length)],
        ['Fecha de Exportación', formatDateTime(ds.exported_at)],
      ];
      for (const [k, v] of summaryRows) summary.addRow({ k, v });

      // 2. Inscritos y Asistentes
      const regSheet = wb.addWorksheet('Inscritos');
      regSheet.columns = [
        { header: 'Código', key: 'code', width: 18 },
        { header: 'Categoría', key: 'category', width: 14 },
        { header: 'Nombres', key: 'first_name', width: 20 },
        { header: 'Apellidos', key: 'last_name', width: 20 },
        { header: 'Tipo Doc', key: 'doc_type', width: 10 },
        { header: 'Documento', key: 'doc_num', width: 16 },
        { header: 'Correo', key: 'email', width: 28 },
        { header: 'Teléfono', key: 'phone', width: 15 },
        { header: 'Empresa', key: 'company', width: 22 },
        { header: 'Cargo', key: 'job_title', width: 18 },
        { header: 'Ciudad', key: 'city', width: 15 },
        { header: 'Estado', key: 'status', width: 14 },
        { header: 'Origen', key: 'source', width: 12 },
        { header: 'Fecha Registro', key: 'created_at', width: 22 },
        { header: 'Ingreso Confirmado', key: 'checked_in_at', width: 22 },
        { header: 'Respuestas Personalizadas', key: 'custom_answers', width: 32 },
      ];
      regSheet.getRow(1).font = { bold: true };
      for (const r of ds.registrations) {
        regSheet.addRow({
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
          source: r.source,
          created_at: formatDateTime(r.created_at),
          checked_in_at: r.checked_in_at ? formatDateTime(r.checked_in_at) : 'Pendiente',
          custom_answers: JSON.stringify(r.custom_answers || {}),
        });
      }

      // 3. Historial de Check-Ins
      const ciSheet = wb.addWorksheet('CheckIns');
      ciSheet.columns = [
        { header: 'ID', key: 'id', width: 38 },
        { header: 'ID Inscripción', key: 'registration_id', width: 38 },
        { header: 'Método', key: 'method', width: 16 },
        { header: 'Resultado', key: 'result', width: 12 },
        { header: 'Motivo', key: 'reason', width: 36 },
        { header: 'Operador (ID)', key: 'scanned_by', width: 38 },
        { header: 'Dispositivo', key: 'device_info', width: 32 },
        { header: 'Fecha y Hora', key: 'created_at', width: 22 },
      ];
      ciSheet.getRow(1).font = { bold: true };
      for (const c of ds.check_ins) {
        ciSheet.addRow({
          id: String(c.id ?? ''),
          registration_id: String(c.registration_id ?? ''),
          method: String(c.method ?? ''),
          result: String(c.result ?? ''),
          reason: String(c.reason ?? ''),
          scanned_by: String(c.scanned_by ?? ''),
          device_info: String(c.device_info ?? ''),
          created_at: formatDateTime(String(c.created_at ?? '')),
        });
      }

      // 4. Campos del Formulario
      const fldSheet = wb.addWorksheet('CamposFormulario');
      fldSheet.columns = [
        { header: 'Clave', key: 'field_key', width: 22 },
        { header: 'Etiqueta', key: 'label', width: 26 },
        { header: 'Tipo', key: 'field_type', width: 14 },
        { header: 'Habilitado', key: 'is_enabled', width: 12 },
        { header: 'Obligatorio', key: 'is_required', width: 12 },
        { header: 'Opciones', key: 'options', width: 30 },
      ];
      fldSheet.getRow(1).font = { bold: true };
      for (const f of ds.registration_fields as Record<string, unknown>[]) {
        fldSheet.addRow({
          field_key: String(f.field_key ?? ''),
          label: String(f.label ?? ''),
          field_type: String(f.field_type ?? ''),
          is_enabled: f.is_enabled ? 'Sí' : 'No',
          is_required: f.is_required ? 'Sí' : 'No',
          options: JSON.stringify(f.options ?? []),
        });
      }

      // 5. Auditoría
      const audSheet = wb.addWorksheet('Auditoria');
      audSheet.columns = [
        { header: 'Fecha y Hora', key: 'created_at', width: 22 },
        { header: 'Acción', key: 'action', width: 22 },
        { header: 'Entidad', key: 'entity_type', width: 20 },
        { header: 'Actor (ID)', key: 'actor_id', width: 38 },
        { header: 'Metadata', key: 'metadata', width: 42 },
      ];
      audSheet.getRow(1).font = { bold: true };
      for (const a of ds.audit_logs) {
        audSheet.addRow({
          created_at: formatDateTime(String(a.created_at ?? '')),
          action: String(a.action ?? ''),
          entity_type: String(a.entity_type ?? ''),
          actor_id: String(a.actor_id ?? ''),
          metadata: JSON.stringify(a.metadata ?? {}),
        });
      }

      const buf = await wb.xlsx.writeBuffer();
      downloadBlob(
        new Blob([buf], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
        `${event.slug}-base-datos-completa.xlsx`
      );
      setFeedback({
        type: 'ok',
        text: `Libro Excel multi-hoja descargado (${ds.registrations.length} inscripciones, ${ds.check_ins.length} validaciones).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al exportar Excel',
      });
    } finally {
      setExporting(null);
    }
  };

  const handleExportJson = async () => {
    setExporting('json');
    setFeedback(null);
    try {
      const ds = await fetchFullEventDataset();
      const json = JSON.stringify(ds, null, 2);
      downloadBlob(new Blob([json], { type: 'application/json' }), `${event.slug}-backup.json`);
      setFeedback({
        type: 'ok',
        text: 'Respaldo JSON estructurado descargado correctamente.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al exportar JSON',
      });
    } finally {
      setExporting(null);
    }
  };

  const handleExportRegistrationsCsv = async () => {
    setExporting('regs_csv');
    setFeedback(null);
    try {
      const sb = supabase!;
      const regs = await fetchAllPaginated<RegistrationWithAttendee>((from, to) =>
        sb
          .from('registrations')
          .select('*, attendees(*)')
          .eq('event_id', event.id)
          .order('created_at', { ascending: false })
          .range(from, to) as unknown as PromiseLike<{ data: RegistrationWithAttendee[] | null; error: { message: string } | null }>
      );
      exportRegistrationsToCsv(regs, `${event.slug}-inscritos.csv`);
      setFeedback({ type: 'ok', text: `CSV de inscritos descargado (${regs.length} filas).` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al exportar CSV',
      });
    } finally {
      setExporting(null);
    }
  };

  const handleExportCheckInsCsv = async () => {
    setExporting('checkins_csv');
    setFeedback(null);
    try {
      const sb = supabase!;
      const rows = await fetchAllPaginated<Record<string, unknown>>((from, to) =>
        sb
          .from('check_ins')
          .select('*')
          .eq('event_id', event.id)
          .order('created_at', { ascending: false })
          .range(from, to) as unknown as PromiseLike<{ data: Record<string, unknown>[] | null; error: { message: string } | null }>
      );
      const headers = ['ID', 'RegistrationId', 'Metodo', 'Resultado', 'Motivo', 'OperadorId', 'Dispositivo', 'FechaHora'];
      const lines = [headers.join(',')];
      for (const c of rows) {
        const vals = [
          c.id,
          c.registration_id,
          c.method,
          c.result,
          c.reason,
          c.scanned_by,
          c.device_info,
          c.created_at,
        ].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`);
        lines.push(vals.join(','));
      }
      downloadBlob(
        new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' }),
        `${event.slug}-historial-ingresos.csv`
      );
      setFeedback({ type: 'ok', text: `CSV de check-ins descargado (${rows.length} filas).` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al exportar CSV de ingresos',
      });
    } finally {
      setExporting(null);
    }
  };

  const summaryItems = [
    { label: 'Inscripciones y Asistentes', value: counts?.registrations ?? 0 },
    { label: 'Validaciones Check-In', value: counts?.checkIns ?? 0 },
    { label: 'Campos del Formulario', value: counts?.fields ?? 0 },
    { label: 'Registros de Auditoría', value: counts?.auditLogs ?? 0 },
    { label: 'Notificaciones de Correo', value: counts?.emails ?? 0 },
  ];

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Dataset overview */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-5 w-5 text-[#0077C8]" />
              Exportación Completa de Base de Datos del Evento
            </CardTitle>
            <CardDescription>
              Descarga de forma aislada toda la información real almacenada en PostgreSQL para{' '}
              <span className="font-medium text-slate-700">{event.name}</span>.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={loadCounts} disabled={loadingCounts}>
            <RefreshCw className={`h-3.5 w-3.5 ${loadingCounts ? 'animate-spin' : ''}`} />
            Actualizar Conteos
          </Button>
        </CardHeader>
        <CardContent className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {summaryItems.map((item) => (
            <div key={item.label} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-medium text-slate-500">{item.label}</p>
              <p className="text-2xl font-bold text-[#0B2D5B] mt-1">
                {loadingCounts ? '—' : item.value}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Export Actions */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileSpreadsheet className="h-5 w-5 text-[#4CAF17]" />
              Libro Excel Multi-Hoja (.xlsx)
            </CardTitle>
            <CardDescription>
              Incluye 5 hojas separadas: Resumen del Evento, Inscritos y Asistentes, Historial Check-Ins, Campos del Formulario y Auditoría.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="primary"
              className="w-full"
              loading={exporting === 'xlsx'}
              onClick={handleExportExcel}
            >
              <Download className="h-4 w-4" />
              Descargar Base Completa (.xlsx)
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileJson className="h-5 w-5 text-[#0077C8]" />
              Respaldo Estructurado (.json)
            </CardTitle>
            <CardDescription>
              Exportación completa en JSON con todas las tablas del evento (incluyendo branding y notificaciones) para respaldo o integración BI.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="secondary"
              className="w-full"
              loading={exporting === 'json'}
              onClick={handleExportJson}
            >
              <Download className="h-4 w-4" />
              Descargar Respaldo Completo (.json)
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="h-5 w-5 text-slate-700" />
              CSV de Inscritos y Asistentes
            </CardTitle>
            <CardDescription>
              Tabla plana compatible con Excel, Google Sheets o herramientas CRM externas.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              className="w-full"
              loading={exporting === 'regs_csv'}
              onClick={handleExportRegistrationsCsv}
            >
              <Download className="h-4 w-4" />
              Descargar Inscritos (.csv)
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="h-5 w-5 text-slate-700" />
              CSV de Historial de Ingresos
            </CardTitle>
            <CardDescription>
              Log completo de intentos de escaneo QR y búsquedas manuales (Verde, Amarillo y Rojo) con fecha y dispositivo.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              className="w-full"
              loading={exporting === 'checkins_csv'}
              onClick={handleExportCheckInsCsv}
            >
              <Download className="h-4 w-4" />
              Descargar Check-Ins (.csv)
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
