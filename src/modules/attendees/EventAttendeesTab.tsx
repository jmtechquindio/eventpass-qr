import { useEffect, useState } from 'react';
import QRCodeLib from 'qrcode';
import {
  CalendarClock,
  Download,
  FileSpreadsheet,
  Mail,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { supabase } from '@/services/supabase';
import type { EventBranding, EventRecord, RegistrationWithAttendee } from '@/types/domain';
import {
  exportRegistrationsToCsv,
  exportRegistrationsToExcel,
  parseAttendeeSpreadsheet,
  type ParsedImportRow,
} from '@/modules/attendees/ImportExportUtils';
import { DigitalAccreditation } from '@/modules/qr/DigitalAccreditation';
import { formatDateTime, getCategoryStyle } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';

interface Props {
  event: EventRecord;
  branding: EventBranding | null;
}

const PAGE_SIZE = 15;

export function EventAttendeesTab({ event, branding }: Props) {
  const [registrations, setRegistrations] = useState<RegistrationWithAttendee[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'checked_in' | 'pending' | 'cancelled'>('all');
  const [page, setPage] = useState(1);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Modals
  const [selectedReg, setSelectedReg] = useState<RegistrationWithAttendee | null>(null);
  const [editingAttendee, setEditingAttendee] = useState(false);
  const [editForm, setEditForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    company: '',
    job_title: '',
    city: '',
  });
  const [qrPreview, setQrPreview] = useState<{ reg: RegistrationWithAttendee; token: string } | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);

  // Manual add form
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newDocType, setNewDocType] = useState('CC');
  const [newDocNumber, setNewDocNumber] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newCompany, setNewCompany] = useState('');
  const [newCategory, setNewCategory] = useState('General');
  const [submitting, setSubmitting] = useState(false);

  // Import state
  const [importRows, setImportRows] = useState<ParsedImportRow[]>([]);
  const [importing, setImporting] = useState(false);

  // Recurring session QR issuance state
  const [sessionDate, setSessionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [issuingSessionQr, setIssuingSessionQr] = useState(false);
  const [sendingSessionEmails, setSendingSessionEmails] = useState(false);
  const [sessionQrResult, setSessionQrResult] = useState<{
    session_date: string;
    count: number;
    credentials: {
      registration_id: string;
      registration_code: string;
      category: string;
      full_name: string;
      document: string;
      email: string;
      session_date: string;
      qr_token: string;
    }[];
  } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const buildFilteredQuery = (selectCols: string, withCount: boolean) => {
    const cleanTerm = debouncedSearch.replace(/[,%()]/g, '');
    const selectStr = cleanTerm ? '*, attendees!inner(*)' : selectCols;
    let query = supabase!
      .from('registrations')
      .select(selectStr, withCount ? { count: 'exact' } : undefined)
      .eq('event_id', event.id);

    if (statusFilter === 'checked_in') {
      query = query.neq('status', 'cancelled').not('checked_in_at', 'is', null);
    } else if (statusFilter === 'pending') {
      query = query.neq('status', 'cancelled').is('checked_in_at', null);
    } else if (statusFilter === 'cancelled') {
      query = query.eq('status', 'cancelled');
    }

    if (cleanTerm) {
      query = query.or(
        `first_name.ilike.%${cleanTerm}%,last_name.ilike.%${cleanTerm}%,document_number.ilike.%${cleanTerm}%,email.ilike.%${cleanTerm}%,company.ilike.%${cleanTerm}%`,
        { referencedTable: 'attendees' }
      );
    }

    return query.order('created_at', { ascending: false });
  };

  const loadRegistrations = async () => {
    if (!supabase) return;
    setLoading(true);
    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    const { data, count, error } = await buildFilteredQuery('*, attendees(*)', true).range(from, to);

    if (error) {
      setFeedback({ type: 'err', text: error.message });
    } else {
      setRegistrations((data as unknown as RegistrationWithAttendee[]) || []);
      setTotalCount(count ?? 0);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadRegistrations();
  }, [event.id, page, statusFilter, debouncedSearch]);

  const fetchAllForExport = async (): Promise<RegistrationWithAttendee[]> => {
    if (!supabase) return [];
    const all: RegistrationWithAttendee[] = [];
    const chunkSize = 1000;
    let offset = 0;
    while (true) {
      const { data, error } = await buildFilteredQuery('*, attendees(*)', false).range(
        offset,
        offset + chunkSize - 1
      );
      if (error || !data || data.length === 0) break;
      all.push(...(data as unknown as RegistrationWithAttendee[]));
      if (data.length < chunkSize) break;
      offset += chunkSize;
    }
    return all;
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const paginated = registrations;

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setSubmitting(true);
    setFeedback(null);

    const { data, error } = await supabase.rpc('register_attendee_for_event', {
      p_event_id: event.id,
      p_first_name: newFirstName,
      p_last_name: newLastName,
      p_document_type: newDocType,
      p_document_number: newDocNumber,
      p_email: newEmail,
      p_phone: newPhone || null,
      p_company: newCompany || null,
      p_job_title: null,
      p_city: null,
      p_custom_answers: {},
      p_privacy_accepted: true,
      p_source: 'admin',
      p_category: newCategory,
    });

    setSubmitting(false);
    if (error) {
      setFeedback({ type: 'err', text: error.message });
      return;
    }

    const res = data as { registration_id: string; registration_code: string; qr_token: string };
    setAddModalOpen(false);
    setNewFirstName('');
    setNewLastName('');
    setNewDocNumber('');
    setNewEmail('');
    setNewPhone('');
    setNewCompany('');
    setNewCategory('General');
    await loadRegistrations();
    setFeedback({
      type: 'ok',
      text: `Asistente registrado (${res.registration_code}). QR generado automáticamente.`,
    });
  };

  const handleRegenerateQr = async (reg: RegistrationWithAttendee) => {
    if (!supabase) return;
    setFeedback(null);
    const { data, error } = await supabase.rpc('regenerate_qr_credential', {
      p_registration_id: reg.id,
    });
    if (error) {
      setFeedback({ type: 'err', text: error.message });
      return;
    }
    const res = data as { qr_token: string };
    setQrPreview({ reg, token: res.qr_token });
    setSelectedReg(null);
    setFeedback({
      type: 'ok',
      text: `Nuevo código QR generado para ${reg.attendees.first_name} ${reg.attendees.last_name}. El anterior fue revocado.`,
    });
  };

  const handleCancelRegistration = async (reg: RegistrationWithAttendee) => {
    if (!supabase) return;
    const { error } = await supabase
      .from('registrations')
      .update({ status: 'cancelled' })
      .eq('id', reg.id);

    if (error) {
      setFeedback({ type: 'err', text: error.message });
      return;
    }
    setSelectedReg(null);
    await loadRegistrations();
    setFeedback({ type: 'ok', text: `Inscripción ${reg.registration_code} cancelada.` });
  };

  const handleResendEmail = async (reg: RegistrationWithAttendee) => {
    if (!supabase) return;
    setFeedback(null);
    const { data, error } = await supabase.functions.invoke('send-accreditation-email', {
      body: {
        eventId: event.id,
        registrationId: reg.id,
        recipientEmail: reg.attendees.email,
        recipientName: `${reg.attendees.first_name} ${reg.attendees.last_name}`,
        eventName: event.name,
        registrationCode: reg.registration_code,
      },
    });

    if (error) {
      setFeedback({ type: 'err', text: `Error al enviar correo: ${error.message}` });
      return;
    }
    const payload = data as { status?: string; message?: string } | null;
    if (payload?.status === 'provider_not_configured') {
      setFeedback({
        type: 'err',
        text: 'Proveedor de correo no configurado (RESEND_API_KEY ausente en Edge Function). El intento quedó registrado sin simular envío.',
      });
    } else {
      setFeedback({ type: 'ok', text: `Acreditación enviada a ${reg.attendees.email}.` });
    }
  };

  const handleAnonymizeAttendee = async (reg: RegistrationWithAttendee) => {
    if (!supabase) return;
    const { error } = await supabase
      .from('attendees')
      .update({
        first_name: 'TITULAR',
        last_name: 'ANONIMIZADO',
        email: `anon-${reg.attendee_id.slice(0, 8)}@redacted.local`,
        phone: null,
        company: null,
        job_title: null,
        city: null,
      })
      .eq('id', reg.attendee_id);

    if (error) {
      setFeedback({ type: 'err', text: error.message });
      return;
    }
    setSelectedReg(null);
    await loadRegistrations();
    setFeedback({ type: 'ok', text: 'Datos personales anonimizados conforme a solicitud del titular (Ley 1581).' });
  };

  const openAttendeeModal = (reg: RegistrationWithAttendee) => {
    setSelectedReg(reg);
    setEditingAttendee(false);
    setEditForm({
      first_name: reg.attendees.first_name,
      last_name: reg.attendees.last_name,
      email: reg.attendees.email,
      phone: reg.attendees.phone || '',
      company: reg.attendees.company || '',
      job_title: reg.attendees.job_title || '',
      city: reg.attendees.city || '',
    });
  };

  const handleSaveAttendeeEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !selectedReg) return;
    setSubmitting(true);
    const { error } = await supabase
      .from('attendees')
      .update({
        first_name: editForm.first_name.trim(),
        last_name: editForm.last_name.trim(),
        email: editForm.email.trim(),
        phone: editForm.phone.trim() || null,
        company: editForm.company.trim() || null,
        job_title: editForm.job_title.trim() || null,
        city: editForm.city.trim() || null,
      })
      .eq('id', selectedReg.attendee_id);

    setSubmitting(false);
    if (error) {
      setFeedback({ type: 'err', text: error.message });
      return;
    }
    setEditingAttendee(false);
    setSelectedReg(null);
    await loadRegistrations();
    setFeedback({ type: 'ok', text: 'Datos del asistente actualizados correctamente.' });
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await parseAttendeeSpreadsheet(file);
      const existingDocs = new Set(registrations.map((r) => r.attendees.document_number));
      const enriched = rows.map((row) => {
        if (!event.allow_duplicate_document && row.document_number && existingDocs.has(row.document_number)) {
          return { ...row, error: 'Documento ya registrado en este evento' };
        }
        return row;
      });
      setImportRows(enriched);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo leer el archivo.',
      });
    }
  };

  const handleConfirmImport = async () => {
    if (!supabase) return;
    const validRows = importRows.filter((r) => !r.error);
    if (validRows.length === 0) return;

    setImporting(true);
    let okCount = 0;
    let errCount = 0;

    for (const row of validRows) {
      const { error } = await supabase.rpc('register_attendee_for_event', {
        p_event_id: event.id,
        p_first_name: row.first_name,
        p_last_name: row.last_name,
        p_document_type: row.document_type,
        p_document_number: row.document_number,
        p_email: row.email,
        p_phone: row.phone || null,
        p_company: row.company || null,
        p_job_title: row.job_title || null,
        p_city: row.city || null,
        p_custom_answers: {},
        p_privacy_accepted: true,
        p_source: 'import',
        p_category: 'General',
      });
      if (error) errCount++;
      else okCount++;
    }

    setImporting(false);
    setImportModalOpen(false);
    setImportRows([]);
    await loadRegistrations();
    setFeedback({
      type: okCount > 0 ? 'ok' : 'err',
      text: `Importación finalizada: ${okCount} registros aceptados con QR generado, ${errCount} rechazados.`,
    });
  };

  const handleIssueSessionQrs = async () => {
    if (!supabase) return;
    setIssuingSessionQr(true);
    setFeedback(null);
    const { data, error } = await supabase.rpc('issue_recurring_qr_for_period', {
      p_event_id: event.id,
      p_session_date: sessionDate,
    });
    setIssuingSessionQr(false);

    if (error) {
      setFeedback({ type: 'err', text: error.message });
      return;
    }

    const res = data as NonNullable<typeof sessionQrResult>;
    setSessionQrResult(res);
    setFeedback({
      type: 'ok',
      text: `Se generaron ${res.count} nuevos códigos QR de un solo uso para la sesión ${res.session_date}. Los QR anteriores quedaron revocados.`,
    });
  };

  const handleSendSessionEmails = async () => {
    if (!supabase || !sessionQrResult) return;
    setSendingSessionEmails(true);
    let sent = 0;
    let failed = 0;

    for (const cred of sessionQrResult.credentials) {
      try {
        const dataUrl = await QRCodeLib.toDataURL(cred.qr_token, { width: 420, margin: 2 });
        const base64 = dataUrl.split(',')[1];
        const { data, error } = await supabase.functions.invoke('send-accreditation-email', {
          body: {
            event_id: event.id,
            registration_id: cred.registration_id,
            template_type: 'accreditation_resend',
            session_date: cred.session_date,
            qr_base64: base64,
          },
        });
        if (error || !(data as { sent?: boolean } | null)?.sent) failed++;
        else sent++;
      } catch {
        failed++;
      }
    }

    setSendingSessionEmails(false);
    setFeedback({
      type: sent > 0 ? 'ok' : 'err',
      text: `Envío de nuevos QR (${sessionQrResult.session_date}): ${sent} enviados, ${failed} fallidos.`,
    });
  };

  const handleDownloadSessionCsv = () => {
    if (!sessionQrResult) return;
    const headers = ['Codigo', 'Nombre', 'Documento', 'Correo', 'Categoria', 'FechaSesion', 'TokenQR'];
    const lines = [headers.join(',')];
    for (const c of sessionQrResult.credentials) {
      lines.push(
        [c.registration_code, c.full_name, c.document, c.email, c.category, c.session_date, c.qr_token]
          .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
          .join(',')
      );
    }
    const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${event.slug}-qrs-${sessionQrResult.session_date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-sm ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Recurring Event: Issue New Per-Session QRs */}
      {event.is_recurring && (
        <Card className="border-blue-200 bg-blue-50/40">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-xl bg-[#0B2D5B] text-white flex items-center justify-center shrink-0">
                <CalendarClock className="h-4 w-4 text-[#84D018]" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#0B2D5B]">
                  Evento Recurrente — Emisión de Nuevos QR por Día / Sesión
                </p>
                <p className="text-xs text-slate-600">
                  Asigna un nuevo QR único para cada asistente en la fecha seleccionada (revoca los QR anteriores para evitar reutilización o ausencias).
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                type="date"
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
                className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-xl"
              />
              <Button size="sm" loading={issuingSessionQr} onClick={handleIssueSessionQrs}>
                <QrCode className="h-3.5 w-3.5" />
                Generar Nuevos QR
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar por nombre, documento, correo o código..."
              className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as typeof statusFilter);
              setPage(1);
            }}
            className="h-10 px-3 text-sm bg-white border border-slate-200 rounded-xl"
          >
            <option value="all">Todos ({totalCount})</option>
            <option value="checked_in">Ingresaron</option>
            <option value="pending">Pendientes</option>
            <option value="cancelled">Cancelados</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              const all = await fetchAllForExport();
              await exportRegistrationsToExcel(all, `${event.slug}-asistentes.xlsx`);
            }}
          >
            <Download className="h-3.5 w-3.5" />
            XLSX
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              const all = await fetchAllForExport();
              exportRegistrationsToCsv(all, `${event.slug}-asistentes.csv`);
            }}
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => setImportModalOpen(true)}>
            <Upload className="h-3.5 w-3.5" />
            Importar Excel/CSV
          </Button>
          <Button size="sm" onClick={() => setAddModalOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Registro Manual
          </Button>
        </div>
      </div>

      {/* Table */}
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Código</th>
                <th className="px-4 py-3">Categoría</th>
                <th className="px-4 py-3">Asistente</th>
                <th className="px-4 py-3">Documento</th>
                <th className="px-4 py-3">Empresa</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Ingreso</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Cargando asistentes...
                  </td>
                </tr>
              ) : paginated.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No se encontraron asistentes con los filtros actuales.
                  </td>
                </tr>
              ) : (
                paginated.map((reg) => (
                  <tr key={reg.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {reg.registration_code}
                    </td>
                    <td className="px-4 py-3">
                      <Badge className={getCategoryStyle(reg.category).badge}>
                        {reg.category || 'General'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {reg.attendees.first_name} {reg.attendees.last_name}
                      </p>
                      <p className="text-xs text-slate-500">{reg.attendees.email}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {reg.attendees.document_type} {reg.attendees.document_number}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{reg.attendees.company || '—'}</td>
                    <td className="px-4 py-3">
                      <Badge
                        className={
                          reg.checked_in_at
                            ? 'bg-emerald-100 text-emerald-700'
                            : reg.status === 'cancelled'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-blue-100 text-blue-700'
                        }
                      >
                        {reg.checked_in_at
                          ? 'Ingresó'
                          : reg.status === 'cancelled'
                          ? 'Cancelado'
                          : 'Confirmado'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {reg.checked_in_at ? formatDateTime(reg.checked_in_at) : 'Pendiente'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="ghost" onClick={() => openAttendeeModal(reg)}>
                        Gestionar
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <CardContent className="py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>
              Página {page} de {totalPages} ({totalCount} resultados)
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Anterior
              </Button>
              <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Siguiente
              </Button>
            </div>
          </CardContent>
        )}
      </Card>

      {/* Individual Attendee Modal */}
      <Modal
        open={Boolean(selectedReg)}
        onClose={() => {
          setSelectedReg(null);
          setEditingAttendee(false);
        }}
        title={selectedReg ? `${selectedReg.attendees.first_name} ${selectedReg.attendees.last_name}` : ''}
        description={selectedReg ? `Inscripción ${selectedReg.registration_code} · Origen: ${selectedReg.source}` : ''}
        maxWidth="max-w-lg"
      >
        {selectedReg && !editingAttendee && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div>
                <p className="text-xs text-slate-400">Documento</p>
                <p className="font-medium text-slate-800">
                  {selectedReg.attendees.document_type} {selectedReg.attendees.document_number}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Correo</p>
                <p className="font-medium text-slate-800 truncate">{selectedReg.attendees.email}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Empresa</p>
                <p className="font-medium text-slate-800">{selectedReg.attendees.company || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Ingreso</p>
                <p className="font-medium text-slate-800">
                  {selectedReg.checked_in_at ? formatDateTime(selectedReg.checked_in_at) : 'Sin ingreso'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Button variant="outline" onClick={() => setEditingAttendee(true)}>
                Editar Datos
              </Button>
              <Button variant="primary" onClick={() => handleRegenerateQr(selectedReg)}>
                <RefreshCw className="h-4 w-4" />
                Regenerar QR
              </Button>
              <Button variant="outline" onClick={() => handleResendEmail(selectedReg)}>
                <Mail className="h-4 w-4" />
                Reenviar Acreditación
              </Button>
              {selectedReg.status !== 'cancelled' && (
                <Button variant="danger" onClick={() => handleCancelRegistration(selectedReg)}>
                  <XCircle className="h-4 w-4" />
                  Cancelar Inscripción
                </Button>
              )}
              <Button variant="outline" onClick={() => handleAnonymizeAttendee(selectedReg)}>
                <ShieldAlert className="h-4 w-4" />
                Anonimizar (Ley 1581)
              </Button>
            </div>
          </div>
        )}

        {selectedReg && editingAttendee && (
          <form onSubmit={handleSaveAttendeeEdit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Nombres"
                required
                value={editForm.first_name}
                onChange={(e) => setEditForm({ ...editForm, first_name: e.target.value })}
              />
              <Input
                label="Apellidos"
                required
                value={editForm.last_name}
                onChange={(e) => setEditForm({ ...editForm, last_name: e.target.value })}
              />
            </div>
            <Input
              label="Correo electrónico"
              type="email"
              required
              value={editForm.email}
              onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Teléfono"
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              />
              <Input
                label="Empresa"
                value={editForm.company}
                onChange={(e) => setEditForm({ ...editForm, company: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Cargo"
                value={editForm.job_title}
                onChange={(e) => setEditForm({ ...editForm, job_title: e.target.value })}
              />
              <Input
                label="Ciudad"
                value={editForm.city}
                onChange={(e) => setEditForm({ ...editForm, city: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setEditingAttendee(false)}>
                Volver
              </Button>
              <Button type="submit" loading={submitting}>
                Guardar Cambios
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* QR Preview Modal after regeneration */}
      <Modal
        open={Boolean(qrPreview)}
        onClose={() => setQrPreview(null)}
        title="Acreditación QR Regenerada"
        description="El código anterior ha sido revocado. Descarga o comparte la nueva credencial."
        maxWidth="max-w-md"
      >
        {qrPreview && (
          <DigitalAccreditation
            event={event}
            branding={{
              organizer_display_name: branding?.organizer_display_name ?? null,
              logo_url: branding?.logo_url ?? null,
              primary_color: branding?.primary_color ?? '#0F172A',
              secondary_color: branding?.secondary_color ?? '#2563EB',
              access_instructions: branding?.access_instructions ?? null,
            }}
            registrationCode={qrPreview.reg.registration_code}
            category={qrPreview.reg.category || 'General'}
            qrToken={qrPreview.token}
            attendee={qrPreview.reg.attendees}
          />
        )}
      </Modal>

      {/* Manual Add Modal */}
      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Registro Manual de Asistente"
        description="Genera inmediatamente una inscripción confirmada y su código QR único."
      >
        <form onSubmit={handleManualAdd} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Nombres" required value={newFirstName} onChange={(e) => setNewFirstName(e.target.value)} />
            <Input label="Apellidos" required value={newLastName} onChange={(e) => setNewLastName(e.target.value)} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Tipo Doc.</label>
              <select
                value={newDocType}
                onChange={(e) => setNewDocType(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-xl"
              >
                <option value="CC">CC</option>
                <option value="CE">CE</option>
                <option value="PAS">PAS</option>
                <option value="NIT">NIT</option>
              </select>
            </div>
            <div className="col-span-2">
              <Input label="Número de Documento" required value={newDocNumber} onChange={(e) => setNewDocNumber(e.target.value)} />
            </div>
          </div>
          <Input label="Correo electrónico" type="email" required value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Teléfono" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} />
            <Input label="Empresa / Institución" value={newCompany} onChange={(e) => setNewCompany(e.target.value)} />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Categoría</label>
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-xl"
            >
              {(event.available_categories || ['General', 'VIP', 'Ponente', 'Prensa']).map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <Button type="button" variant="ghost" onClick={() => setAddModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={submitting}>
              <UserCheck className="h-4 w-4" />
              Registrar y Generar QR
            </Button>
          </div>
        </form>
      </Modal>

      {/* Import XLSX/CSV Modal */}
      <Modal
        open={importModalOpen}
        onClose={() => {
          setImportModalOpen(false);
          setImportRows([]);
        }}
        title="Importar Asistentes (XLSX / CSV)"
        description="Columnas esperadas: Nombres, Apellidos, Tipo Documento, Documento, Correo, Teléfono, Empresa."
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <label className="flex flex-col items-center justify-center gap-2 p-6 border-2 border-dashed border-slate-300 rounded-2xl cursor-pointer hover:bg-slate-50">
            <FileSpreadsheet className="h-8 w-8 text-blue-600" />
            <span className="text-sm font-medium text-slate-700">
              Seleccionar archivo .xlsx o .csv
            </span>
            <input type="file" accept=".xlsx,.csv" onChange={handleFileSelect} className="hidden" />
          </label>

          {importRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>
                  Total: {importRows.length} · Válidos: {importRows.filter((r) => !r.error).length} · Con errores:{' '}
                  {importRows.filter((r) => r.error).length}
                </span>
              </div>
              <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2">Fila</th>
                      <th className="px-3 py-2">Nombre</th>
                      <th className="px-3 py-2">Documento</th>
                      <th className="px-3 py-2">Correo</th>
                      <th className="px-3 py-2">Validación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {importRows.map((row) => (
                      <tr key={row.rowNumber} className={row.error ? 'bg-rose-50/60' : ''}>
                        <td className="px-3 py-2">{row.rowNumber}</td>
                        <td className="px-3 py-2">
                          {row.first_name} {row.last_name}
                        </td>
                        <td className="px-3 py-2">
                          {row.document_type} {row.document_number}
                        </td>
                        <td className="px-3 py-2">{row.email}</td>
                        <td className="px-3 py-2">
                          {row.error ? (
                            <span className="text-rose-600 font-medium">{row.error}</span>
                          ) : (
                            <span className="text-emerald-600 font-medium flex items-center gap-1">
                              <QrCode className="h-3 w-3" /> Listo
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="ghost"
                  onClick={() => {
                    setImportModalOpen(false);
                    setImportRows([]);
                  }}
                >
                  Cancelar
                </Button>
                <Button
                  loading={importing}
                  disabled={importRows.filter((r) => !r.error).length === 0}
                  onClick={handleConfirmImport}
                >
                  Confirmar Importación y Generar QR
                </Button>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Recurring Session QRs Issued Modal */}
      <Modal
        open={Boolean(sessionQrResult)}
        onClose={() => setSessionQrResult(null)}
        title={`Nuevos QR Generados (${sessionQrResult?.session_date || ''})`}
        description={`Se asignó un nuevo QR de un solo uso a ${sessionQrResult?.count ?? 0} asistentes inscritos.`}
        maxWidth="max-w-2xl"
      >
        {sessionQrResult && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="primary"
                loading={sendingSessionEmails}
                onClick={handleSendSessionEmails}
              >
                <Mail className="h-4 w-4" />
                Enviar Nuevo QR por Correo a Todos
              </Button>
              <Button size="sm" variant="outline" onClick={handleDownloadSessionCsv}>
                <Download className="h-4 w-4" />
                Descargar Listado (CSV)
              </Button>
            </div>

            <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
              {sessionQrResult.credentials.map((c) => (
                <div key={c.registration_id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{c.full_name}</p>
                    <p className="text-slate-500 truncate">
                      {c.document} · {c.email} · {c.registration_code}
                    </p>
                  </div>
                  <Badge className={getCategoryStyle(c.category).badge}>{c.category}</Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
