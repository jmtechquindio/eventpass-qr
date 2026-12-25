import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  AreaChart,
  Area,
} from 'recharts';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Clock,
  Download,
  RefreshCw,
  Users,
  XCircle,
} from 'lucide-react';
import { supabase } from '@/services/supabase';
import type { EventRecord, RegistrationWithAttendee } from '@/types/domain';
import {
  exportRegistrationsToCsv,
  exportRegistrationsToExcel,
} from '@/modules/attendees/ImportExportUtils';
import { formatDateTime } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';

interface DashboardStats {
  max_capacity: number;
  total_confirmed: number;
  checked_in: number;
  pending: number;
  cancelled: number;
  attendance_rate: number;
  registrations_by_day: { day: string; count: number }[];
  checkins_by_hour: { hour: string; count: number }[];
  by_category?: { category: string; count: number; checked_in: number }[];
}

interface CheckInHistoryRow {
  id: string;
  result: 'green' | 'yellow' | 'red';
  reason: string;
  created_at: string;
  registrations: {
    registration_code: string;
    attendees: {
      first_name: string;
      last_name: string;
      document_number: string;
    };
  } | null;
}

export function EventDashboardTab({ event }: { event: EventRecord }) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [registrations, setRegistrations] = useState<RegistrationWithAttendee[]>([]);
  const [recentCheckIns, setRecentCheckIns] = useState<CheckInHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = async () => {
    if (!supabase) return;
    setLoading(true);
    setErrorMsg(null);

    const [statsRes, regsRes, checkinsRes] = await Promise.all([
      supabase.rpc('get_event_dashboard_stats', { p_event_id: event.id }),
      supabase
        .from('registrations')
        .select('*, attendees(*)')
        .eq('event_id', event.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('check_ins')
        .select('id, result, reason, created_at, registrations(registration_code, attendees(first_name, last_name, document_number))')
        .eq('event_id', event.id)
        .order('created_at', { ascending: false })
        .limit(10),
    ]);

    if (statsRes.error) {
      setErrorMsg(statsRes.error.message);
    } else if (statsRes.data) {
      setStats(statsRes.data as DashboardStats);
    }

    if (!regsRes.error && regsRes.data) {
      setRegistrations(regsRes.data as unknown as RegistrationWithAttendee[]);
    }

    if (!checkinsRes.error && checkinsRes.data) {
      setRecentCheckIns(checkinsRes.data as unknown as CheckInHistoryRow[]);
    }

    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, [event.id]);

  const handleExport = async (
    filter: 'all' | 'checked_in' | 'pending',
    format: 'xlsx' | 'csv'
  ) => {
    let subset = registrations;
    let suffix = 'todos';
    if (filter === 'checked_in') {
      subset = registrations.filter((r) => r.status !== 'cancelled' && r.checked_in_at !== null);
      suffix = 'ingresaron';
    } else if (filter === 'pending') {
      subset = registrations.filter((r) => r.status !== 'cancelled' && r.checked_in_at === null);
      suffix = 'pendientes';
    }

    if (format === 'xlsx') {
      await exportRegistrationsToExcel(subset, `${event.slug}-${suffix}.xlsx`);
    } else {
      exportRegistrationsToCsv(subset, `${event.slug}-${suffix}.csv`);
    }
  };

  if (loading && !stats) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-28 bg-white rounded-2xl border border-slate-200 animate-pulse" />
        ))}
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
        {errorMsg}
      </div>
    );
  }

  const capacityPercent = stats
    ? Math.min(100, Math.round((stats.total_confirmed / Math.max(stats.max_capacity, 1)) * 100))
    : 0;

  const kpis = [
    {
      label: 'Total Inscritos',
      value: stats?.total_confirmed ?? 0,
      sub: `Capacidad: ${stats?.max_capacity ?? event.max_capacity}`,
      icon: Users,
      color: 'text-blue-600 bg-blue-50',
    },
    {
      label: 'Ingresaron',
      value: stats?.checked_in ?? 0,
      sub: `${stats?.attendance_rate ?? 0}% de asistencia`,
      icon: CheckCircle2,
      color: 'text-emerald-600 bg-emerald-50',
    },
    {
      label: 'Pendientes',
      value: stats?.pending ?? 0,
      sub: 'Por ingresar',
      icon: Clock,
      color: 'text-amber-600 bg-amber-50',
    },
    {
      label: 'Ocupación',
      value: `${capacityPercent}%`,
      sub: `${stats?.total_confirmed ?? 0} / ${stats?.max_capacity ?? event.max_capacity}`,
      icon: Users,
      color: 'text-indigo-600 bg-indigo-50',
    },
    {
      label: 'Cancelados',
      value: stats?.cancelled ?? 0,
      sub: 'Inscripciones anuladas',
      icon: XCircle,
      color: 'text-rose-600 bg-rose-50',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">Indicadores en Tiempo Real</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadData}>
            <RefreshCw className="h-3.5 w-3.5" />
            Actualizar
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleExport('all', 'xlsx')}>
            <Download className="h-3.5 w-3.5" />
            Excel Completo
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleExport('checked_in', 'xlsx')}>
            <Download className="h-3.5 w-3.5" />
            Excel Asistentes
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleExport('pending', 'csv')}>
            <Download className="h-3.5 w-3.5" />
            CSV Pendientes
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {kpis.map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <motion.div
              key={kpi.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.04 }}
            >
              <Card>
                <CardContent className="p-4 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                    <p className="text-2xl font-bold text-slate-900 mt-1">{kpi.value}</p>
                    <p className="text-[11px] text-slate-400 mt-1">{kpi.sub}</p>
                  </div>
                  <div className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${kpi.color}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>

      {/* Capacity Progress */}
      <Card>
        <CardContent className="py-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 mb-2">
            <span>Asistencia frente a capacidad máxima</span>
            <span>
              {stats?.checked_in ?? 0} ingresados · {stats?.total_confirmed ?? 0} inscritos ·{' '}
              {stats?.max_capacity ?? event.max_capacity} cupos
            </span>
          </div>
          <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden flex">
            <div
              className="bg-emerald-500 h-full transition-all"
              style={{
                width: `${Math.min(100, ((stats?.checked_in ?? 0) / Math.max(stats?.max_capacity ?? 1, 1)) * 100)}%`,
              }}
              title="Ingresaron"
            />
            <div
              className="bg-blue-400 h-full transition-all"
              style={{
                width: `${Math.min(100, ((stats?.pending ?? 0) / Math.max(stats?.max_capacity ?? 1, 1)) * 100)}%`,
              }}
              title="Inscritos pendientes"
            />
          </div>
        </CardContent>
      </Card>

      {/* Category Breakdown */}
      {stats?.by_category && stats.by_category.length > 0 && (
        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold text-slate-900">Distribución por Categoría</h3>
          </CardHeader>
          <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {stats.by_category.map((cat) => (
              <div key={cat.category} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-xs font-semibold text-slate-700">{cat.category}</p>
                <p className="text-xl font-bold text-[#0B2D5B] mt-1">{cat.count}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {cat.checked_in} ingresaron
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold text-slate-900">Inscripciones por Día</h3>
          </CardHeader>
          <CardContent className="h-64">
            {stats && stats.registrations_by_day.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.registrations_by_day}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="count"
                    name="Inscritos"
                    stroke="#2563EB"
                    fill="#DBEAFE"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                Sin inscripciones registradas aún
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold text-slate-900">Ingresos por Hora</h3>
          </CardHeader>
          <CardContent className="h-64">
            {stats && stats.checkins_by_hour.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.checkins_by_hour}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="hour" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Ingresos" fill="#10B981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                Sin ingresos registrados aún
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold text-slate-900">Últimos Registros</h3>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100">
            {registrations.slice(0, 6).map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 truncate">
                    {r.attendees.first_name} {r.attendees.last_name}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {r.attendees.document_type} {r.attendees.document_number} · {r.registration_code}
                  </p>
                </div>
                <Badge
                  className={
                    r.checked_in_at
                      ? 'bg-emerald-100 text-emerald-700'
                      : r.status === 'cancelled'
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-slate-100 text-slate-700'
                  }
                >
                  {r.checked_in_at ? 'Ingresó' : r.status === 'cancelled' ? 'Cancelado' : 'Pendiente'}
                </Badge>
              </div>
            ))}
            {registrations.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-400">Sin registros aún</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold text-slate-900">Ingresos y Validaciones Recientes</h3>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100">
            {recentCheckIns.map((ci) => (
              <div key={ci.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 truncate">
                    {ci.registrations?.attendees
                      ? `${ci.registrations.attendees.first_name} ${ci.registrations.attendees.last_name}`
                      : 'Token desconocido'}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {ci.reason} · {formatDateTime(ci.created_at)}
                  </p>
                </div>
                <Badge
                  className={
                    ci.result === 'green'
                      ? 'bg-emerald-100 text-emerald-700'
                      : ci.result === 'yellow'
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-rose-100 text-rose-700'
                  }
                >
                  {ci.result.toUpperCase()}
                </Badge>
              </div>
            ))}
            {recentCheckIns.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-400">Sin validaciones aún</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
