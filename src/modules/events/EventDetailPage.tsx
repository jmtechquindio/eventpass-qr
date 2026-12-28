import { Suspense, lazy, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  BarChart3,
  Check,
  Copy,
  Database,
  ExternalLink,
  ListChecks,
  Palette,
  Users,
} from 'lucide-react';
import { supabase } from '@/services/supabase';
import type { EventBranding, EventRecord, EventStatus } from '@/types/domain';
import { EVENT_STATUS_LABELS } from '@/utils/format';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

const EventDashboardTab = lazy(() =>
  import('@/modules/reports/EventDashboardTab').then((m) => ({ default: m.EventDashboardTab }))
);
const EventAttendeesTab = lazy(() =>
  import('@/modules/attendees/EventAttendeesTab').then((m) => ({ default: m.EventAttendeesTab }))
);
const EventBrandingEditor = lazy(() =>
  import('@/modules/branding/EventBrandingEditor').then((m) => ({ default: m.EventBrandingEditor }))
);
const EventFormBuilder = lazy(() =>
  import('@/modules/events/EventFormBuilder').then((m) => ({ default: m.EventFormBuilder }))
);
const EventCertificatesTab = lazy(() =>
  import('@/modules/certificates/EventCertificatesTab').then((m) => ({ default: m.EventCertificatesTab }))
);
const EventDataExportTab = lazy(() =>
  import('@/modules/reports/EventDataExportTab').then((m) => ({ default: m.EventDataExportTab }))
);

type TabKey = 'dashboard' | 'attendees' | 'branding' | 'form' | 'certificates' | 'export';

export function EventDetailPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const [event, setEvent] = useState<EventRecord | null>(null);
  const [branding, setBranding] = useState<EventBranding | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabKey>('dashboard');
  const [copied, setCopied] = useState(false);

  const loadEvent = async () => {
    if (!supabase || !eventId) return;
    setLoading(true);
    const [evRes, brRes] = await Promise.all([
      supabase.from('events').select('*').eq('id', eventId).maybeSingle(),
      supabase.from('event_branding').select('*').eq('event_id', eventId).maybeSingle(),
    ]);
    if (evRes.data) setEvent(evRes.data as EventRecord);
    if (brRes.data) setBranding(brRes.data as EventBranding);
    setLoading(false);
  };

  useEffect(() => {
    loadEvent();
  }, [eventId]);

  const handleStatusChange = async (newStatus: EventStatus) => {
    if (!supabase || !event) return;
    const { error } = await supabase
      .from('events')
      .update({ status: newStatus })
      .eq('id', event.id);
    if (!error) {
      setEvent({ ...event, status: newStatus });
    }
  };

  const copyPublicLink = () => {
    if (!event) return;
    const base = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;
    const url = `${window.location.origin}${base}registro/${event.slug}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) {
    return <div className="h-64 bg-white rounded-2xl border border-slate-200 animate-pulse" />;
  }

  if (!event) {
    return (
      <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center space-y-3">
        <p className="text-base font-medium text-slate-800">Evento no encontrado</p>
        <Link to="/admin/eventos">
          <Button variant="outline">Volver a Eventos</Button>
        </Link>
      </div>
    );
  }

  const st = EVENT_STATUS_LABELS[event.status] ?? EVENT_STATUS_LABELS.draft;

  const tabs: { key: TabKey; label: string; icon: typeof BarChart3 }[] = [
    { key: 'dashboard', label: 'Dashboard y Reportes', icon: BarChart3 },
    { key: 'attendees', label: 'Asistentes e Importación', icon: Users },
    { key: 'branding', label: 'Branding', icon: Palette },
    { key: 'form', label: 'Formulario y Reglas', icon: ListChecks },
    { key: 'certificates', label: 'Certificados', icon: Award },
    { key: 'export', label: 'Exportar Datos', icon: Database },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            to="/admin/eventos"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver a Eventos
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">{event.name}</h1>
            <Badge className={st.color}>{st.label}</Badge>
          </div>
          <p className="text-xs text-slate-500">
            Enlace público: <code className="bg-slate-100 px-1.5 py-0.5 rounded">/registro/{event.slug}</code>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={event.status}
            onChange={(e) => handleStatusChange(e.target.value as EventStatus)}
            aria-label="Estado del evento"
            className="h-9 px-3 text-sm bg-white border border-slate-200 rounded-xl font-medium text-slate-700"
          >
            <option value="draft">Borrador</option>
            <option value="published">Publicado</option>
            <option value="active">Activo (En curso)</option>
            <option value="finished">Finalizado</option>
            <option value="cancelled">Cancelado</option>
          </select>

          <Button variant="outline" size="sm" onClick={copyPublicLink}>
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copiado' : 'Copiar Enlace'}
          </Button>

          {(event.status === 'published' || event.status === 'active') && (
            <Link to={`/registro/${event.slug}`} target="_blank" rel="noreferrer">
              <Button size="sm">
                <ExternalLink className="h-3.5 w-3.5" />
                Abrir Página Pública
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-t-xl whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-slate-900 text-slate-900 bg-white'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <Suspense fallback={<div className="h-64 bg-white rounded-2xl border border-slate-200 animate-pulse" />}>
        {tab === 'dashboard' && <EventDashboardTab event={event} />}
        {tab === 'attendees' && <EventAttendeesTab event={event} branding={branding} />}
        {tab === 'branding' && <EventBrandingEditor event={event} />}
        {tab === 'form' && (
          <EventFormBuilder
            event={event}
            onEventUpdated={(updated) => setEvent(updated)}
          />
        )}
        {tab === 'certificates' && (
          <EventCertificatesTab event={event} branding={branding} onEventUpdated={loadEvent} />
        )}
        {tab === 'export' && <EventDataExportTab event={event} />}
      </Suspense>
    </div>
  );
}
