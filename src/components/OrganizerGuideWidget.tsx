import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Compass,
  HelpCircle,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/services/supabase';

interface ProgressState {
  eventsCount: number;
  publishedEventsCount: number;
  membersCount: number;
  firstEventId: string | null;
}

export function OrganizerGuideWidget() {
  const { activeOrg } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [progress, setProgress] = useState<ProgressState>({
    eventsCount: 0,
    publishedEventsCount: 0,
    membersCount: 0,
    firstEventId: null,
  });

  useEffect(() => {
    const loadProgress = async () => {
      if (!supabase || !activeOrg) {
        setProgress({
          eventsCount: 0,
          publishedEventsCount: 0,
          membersCount: 0,
          firstEventId: null,
        });
        return;
      }

      const [evRes, pubRes, memRes] = await Promise.all([
        supabase
          .from('events')
          .select('id', { count: 'exact' })
          .eq('organization_id', activeOrg.id)
          .order('created_at', { ascending: false })
          .limit(1),
        supabase
          .from('events')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', activeOrg.id)
          .in('status', ['published', 'active']),
        supabase
          .from('organization_members')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', activeOrg.id),
      ]);

      setProgress({
        eventsCount: evRes.count ?? 0,
        publishedEventsCount: pubRes.count ?? 0,
        membersCount: memRes.count ?? 0,
        firstEventId: evRes.data?.[0]?.id ?? null,
      });
    };

    loadProgress();
  }, [activeOrg?.id, location.pathname]);

  const steps = useMemo(
    () => [
      {
        id: 'org',
        title: '1. Crea tu organización',
        desc: 'Define el nombre comercial y logo institucional.',
        done: Boolean(activeOrg),
        to: '/admin/organizaciones',
        cta: 'Ir a Organizaciones',
      },
      {
        id: 'event',
        title: '2. Crea tu primer evento',
        desc: 'Configura fechas, ubicación y capacidad máxima.',
        done: progress.eventsCount > 0,
        to: '/admin/eventos',
        cta: 'Ir a Eventos',
      },
      {
        id: 'publish',
        title: '3. Personaliza marca y publica',
        desc: 'Sube logo/portada y cambia el estado a "Publicado".',
        done: progress.publishedEventsCount > 0,
        to: progress.firstEventId ? `/admin/eventos/${progress.firstEventId}` : '/admin/eventos',
        cta: 'Gestionar Evento',
      },
      {
        id: 'team',
        title: '4. Asigna equipo de puerta',
        desc: 'Agrega operadores con rol Personal de Acceso.',
        done: progress.membersCount > 1,
        to: '/admin/equipo',
        cta: 'Ir a Equipo',
      },
      {
        id: 'scanner',
        title: '5. Opera el Control de Acceso',
        desc: 'Escanea QR desde celulares o usa búsqueda manual.',
        done: false,
        to: '/admin/escaner',
        cta: 'Abrir Escáner',
      },
    ],
    [activeOrg, progress]
  );

  const completedCount = steps.slice(0, 4).filter((s) => s.done).length;
  const pct = Math.round((completedCount / 4) * 100);

  const contextualTip = useMemo(() => {
    const p = location.pathname;
    if (p.includes('/organizaciones')) {
      return 'Consejo: Cada organización es independiente. Sube su logo en PNG, JPG, WEBP o SVG.';
    }
    if (p.includes('/escaner')) {
      return 'Consejo: Si la cámara falla en un equipo, usa Búsqueda Manual por cédula o código REG-.';
    }
    if (p.includes('/equipo')) {
      return 'Consejo: Asigna "Personal de Acceso" a quienes solo estarán en puerta escaneando QR.';
    }
    if (p.includes('/eventos/')) {
      return 'Consejo: Cambia el estado a "Publicado" arriba a la derecha para habilitar el enlace /registro/<slug>.';
    }
    return 'Consejo: Sigue estos pasos en orden para lanzar tu evento con acreditación QR en minutos.';
  }, [location.pathname]);

  return (
    <div className="fixed bottom-5 right-5 z-40">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            className="mb-3 w-[340px] sm:w-[380px] bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-[#0B2D5B] to-[#0077C8] text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-xl bg-white/15 flex items-center justify-center">
                  <Sparkles className="h-4 w-4 text-[#9BE552]" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold leading-none">Asistente del Organizador</h3>
                  <p className="text-[11px] text-slate-200 mt-1">
                    Progreso de configuración: {pct}%
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar asistente"
                className="p-1.5 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Progress Bar */}
            <div className="h-1.5 w-full bg-slate-100">
              <div
                className="h-full bg-[#5BB718] transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>

            {/* Contextual Tip */}
            <div className="px-4 py-2.5 bg-blue-50/70 border-b border-slate-100 text-xs text-[#0B2D5B]">
              {contextualTip}
            </div>

            {/* Checklist */}
            <div className="p-3 space-y-2 max-h-[320px] overflow-y-auto">
              {steps.map((step) => (
                <Link
                  key={step.id}
                  to={step.to}
                  onClick={() => setOpen(false)}
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-colors ${
                    step.done
                      ? 'bg-emerald-50/50 border-emerald-200/70 hover:bg-emerald-50'
                      : 'bg-white border-slate-200 hover:border-[#0077C8]/50 hover:bg-slate-50'
                  }`}
                >
                  {step.done ? (
                    <CheckCircle2 className="h-4 w-4 text-[#4CAF17] shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="h-4 w-4 text-slate-300 shrink-0 mt-0.5" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-[#0B2D5B]">{step.title}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">{step.desc}</p>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0077C8] mt-1">
                      {step.cta}
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>

            {/* Footer */}
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs">
              <Link
                to="/admin/ayuda"
                onClick={() => setOpen(false)}
                className="inline-flex items-center gap-1.5 font-medium text-[#0B2D5B] hover:text-[#0077C8]"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                Ver Centro de Ayuda y Presentación
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 h-11 px-4 rounded-full bg-[#0B2D5B] hover:bg-[#082246] text-white shadow-lg border border-white/10 text-xs font-semibold transition-all cursor-pointer ml-auto"
      >
        <Compass className="h-4 w-4 text-[#84D018]" />
        <span>Guía del Organizador</span>
        {pct < 100 && (
          <span className="px-1.5 py-0.5 rounded-full bg-[#5BB718] text-white text-[10px]">
            {pct}%
          </span>
        )}
      </button>
    </div>
  );
}
