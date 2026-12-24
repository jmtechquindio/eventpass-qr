export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d);
}

export function formatDateOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'long',
  }).format(d);
}

export const EVENT_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  draft: { label: 'Borrador', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  published: { label: 'Publicado', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  active: { label: 'Activo', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  finished: { label: 'Finalizado', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  cancelled: { label: 'Cancelado', color: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export const ROLE_LABELS: Record<string, string> = {
  org_admin: 'Administrador de Organización',
  event_coordinator: 'Coordinador de Evento',
  access_staff: 'Personal de Acceso',
};
