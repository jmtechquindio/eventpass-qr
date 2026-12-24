import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CalendarDays, ExternalLink, MapPin, Plus, Settings, Users } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/services/supabase';
import type { EventRecord } from '@/types/domain';
import { EVENT_STATUS_LABELS, formatDateTime, slugify } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';

const createEventSchema = z.object({
  name: z.string().min(3, 'Nombre requerido'),
  slug: z.string().min(3, 'Slug requerido').regex(/^[a-z0-9-]+$/, 'Solo minúsculas, números y guiones'),
  description: z.string().optional(),
  starts_at: z.string().min(1, 'Fecha de inicio requerida'),
  ends_at: z.string().min(1, 'Fecha de fin requerida'),
  schedule_text: z.string().optional(),
  location: z.string().min(2, 'Ubicación requerida'),
  max_capacity: z.coerce.number().int().min(1, 'Capacidad mínima 1'),
});

type CreateEventValues = z.infer<typeof createEventSchema>;

export function EventsListPage() {
  const { activeOrg, activeRole } = useAuth();
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateEventValues>({
    resolver: zodResolver(createEventSchema) as never,
    defaultValues: { max_capacity: 200 },
  });

  const loadEvents = async () => {
    if (!supabase || !activeOrg) {
      setEvents([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error } = await supabase
      .from('events')
      .select('*')
      .eq('organization_id', activeOrg.id)
      .order('starts_at', { ascending: false });

    if (error) setErrorMsg(error.message);
    else setEvents((data as EventRecord[]) || []);
    setLoading(false);
  };

  useEffect(() => {
    loadEvents();
  }, [activeOrg?.id]);

  const onCreateEvent = async (values: CreateEventValues) => {
    if (!supabase || !activeOrg) return;
    setErrorMsg(null);
    const { error } = await supabase.rpc('create_event_with_defaults', {
      p_organization_id: activeOrg.id,
      p_name: values.name,
      p_slug: values.slug,
      p_description: values.description || '',
      p_starts_at: new Date(values.starts_at).toISOString(),
      p_ends_at: new Date(values.ends_at).toISOString(),
      p_schedule_text: values.schedule_text || '',
      p_location: values.location,
      p_max_capacity: values.max_capacity,
    });

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    reset();
    setModalOpen(false);
    loadEvents();
  };

  if (!activeOrg) {
    return (
      <Card>
        <CardContent className="py-12 text-center space-y-3">
          <p className="text-base font-medium text-slate-800">No hay una organización seleccionada</p>
          <p className="text-sm text-slate-500">
            Crea o selecciona una organización para comenzar a gestionar eventos.
          </p>
          <Link to="/admin/organizaciones">
            <Button className="mt-2">Ir a Organizaciones</Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Eventos</h1>
          <p className="text-sm text-slate-500 mt-1">
            Gestiona los eventos, branding e inscripciones de <span className="font-medium text-slate-700">{activeOrg.name}</span>.
          </p>
        </div>
        {activeRole === 'org_admin' && (
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Crear Evento
          </Button>
        )}
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-48 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : events.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <CalendarDays className="h-10 w-10 text-slate-400 mx-auto" />
            <h3 className="text-base font-semibold text-slate-900">Aún no hay eventos</h3>
            <p className="text-sm text-slate-500">
              Crea tu primer evento para personalizar su marca y abrir el registro público.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {events.map((ev) => {
            const st = EVENT_STATUS_LABELS[ev.status] ?? EVENT_STATUS_LABELS.draft;
            return (
              <Card key={ev.id} className="flex flex-col justify-between hover:shadow-md transition-shadow">
                <CardContent className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <Badge className={st.color}>{st.label}</Badge>
                    <span className="text-xs text-slate-500 flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      Cap. {ev.max_capacity}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-lg font-semibold text-slate-900 line-clamp-1">{ev.name}</h3>
                    <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                      <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                      {formatDateTime(ev.starts_at)}
                    </p>
                    {ev.location && (
                      <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{ev.location}</span>
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <Link to={`/admin/eventos/${ev.id}`}>
                      <Button size="sm" variant="primary">
                        <Settings className="h-3.5 w-3.5" />
                        Gestionar
                      </Button>
                    </Link>
                    {(ev.status === 'published' || ev.status === 'active') && (
                      <Link
                        to={`/registro/${ev.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                      >
                        Página pública
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Crear Nuevo Evento"
        description="Configura los datos base. Luego podrás personalizar branding y formulario."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSubmit(onCreateEvent)} className="space-y-4">
          <Input
            label="Nombre del evento"
            required
            placeholder="Ej. Congreso Empresarial 2026"
            {...register('name', {
              onChange: (e) => setValue('slug', slugify(e.target.value)),
            })}
            error={errors.name?.message}
          />
          <Input
            label="URL pública (/registro/...)"
            required
            placeholder="congreso-empresarial-2026"
            {...register('slug')}
            error={errors.slug?.message}
          />
          <Textarea
            label="Descripción"
            rows={2}
            placeholder="Resumen del evento para los asistentes"
            {...register('description')}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Inicio"
              type="datetime-local"
              required
              {...register('starts_at')}
              error={errors.starts_at?.message}
            />
            <Input
              label="Finalización"
              type="datetime-local"
              required
              {...register('ends_at')}
              error={errors.ends_at?.message}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Ubicación"
              required
              placeholder="Centro de Convenciones"
              {...register('location')}
              error={errors.location?.message}
            />
            <Input
              label="Capacidad máxima"
              type="number"
              required
              {...register('max_capacity')}
              error={errors.max_capacity?.message}
            />
          </div>
          <Input
            label="Horario legible (opcional)"
            placeholder="Ej. 8:00 AM - 5:00 PM"
            {...register('schedule_text')}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={isSubmitting}>
              Crear Evento
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
