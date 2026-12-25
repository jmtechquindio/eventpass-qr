import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  Palette,
  QrCode,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';

interface Slide {
  id: string;
  tag: string;
  title: string;
  subtitle: string;
  highlights: string[];
  accent: string;
  icon: typeof QrCode;
}

const SLIDES: Slide[] = [
  {
    id: 'overview',
    tag: '01 · Visión General',
    title: 'KIRMA · EventPass QR: Gestión Multievento y Control de Acceso',
    subtitle:
      'Plataforma SaaS multi-tenant de KIRMA Tecnología Regenerativa para empresas, instituciones y organizadores que necesitan inscripciones confiables, branding propio y control de ingreso en tiempo real.',
    highlights: [
      'Múltiples organizaciones aisladas en una misma plataforma.',
      'Cada evento cuenta con enlace público e identidad visual independiente.',
      'Validación QR atómica en servidor sin depender del estado local.',
    ],
    accent: 'from-[#071E3D] via-[#0B2D5B] to-[#0077C8]',
    icon: QrCode,
  },
  {
    id: 'multitenant',
    tag: '02 · Arquitectura Multi-Tenant',
    title: 'Aislamiento Total por Organización y Rol',
    subtitle:
      'Jerarquía Plataforma → Organizaciones → Eventos con Row Level Security (RLS) en PostgreSQL para garantizar confidencialidad absoluta.',
    highlights: [
      'Superadmin, Administrador de Organización, Coordinador y Personal de Acceso.',
      'Ninguna organización puede consultar asistentes ni métricas de otra.',
      'El personal de acceso solo escanea y valida; no puede alterar registros.',
    ],
    accent: 'from-slate-900 to-indigo-900',
    icon: Building2,
  },
  {
    id: 'branding',
    tag: '03 · Marca Blanca y Formularios',
    title: 'Identidad Visual Propia por Cada Evento',
    subtitle:
      'Editor visual en vivo con carga de logo (PNG, JPG, WEBP o SVG sanitizado), portada, paleta de colores y campos configurables.',
    highlights: [
      'Página pública independiente /registro/<slug> sin marca de plataforma.',
      'Campos estándar + preguntas personalizadas y listas desplegables.',
      'Importación masiva desde Excel/CSV con validación previa de duplicados.',
    ],
    accent: 'from-blue-900 to-cyan-800',
    icon: Palette,
  },
  {
    id: 'security',
    tag: '04 · Seguridad QR y Ley 1581',
    title: 'Tokens Criptográficos y Control Atómico',
    subtitle:
      'Cada inscripción genera un token aleatorio de 256 bits; la base de datos almacena únicamente su hash SHA-256 sin exponer datos personales en el QR.',
    highlights: [
      'Bloqueo transaccional (FOR UPDATE) e índice único parcial contra doble ingreso.',
      'Si dos dispositivos escanean al mismo tiempo, solo el primero obtiene VERDE.',
      'Cumplimiento Ley 1581 de 2012: consentimiento expreso y anonimización.',
    ],
    accent: 'from-[#0B2D5B] to-[#1B8A2F]',
    icon: ShieldCheck,
  },
  {
    id: 'scanner',
    tag: '05 · Operación en Puerta',
    title: 'Escáner Móvil PWA + Búsqueda Manual',
    subtitle:
      'Interfaz optimizada para celulares y tabletas con cámara trasera/frontal, semáforo instantáneo y respaldo por documento o código.',
    highlights: [
      'VERDE: Acceso autorizado y registrado con fecha, hora y operador.',
      'AMARILLO: Código válido que requiere revisión administrativa.',
      'ROJO: Código inválido, cancelado o ya utilizado (muestra hora original).',
    ],
    accent: 'from-slate-900 to-emerald-900',
    icon: ScanLine,
  },
  {
    id: 'analytics',
    tag: '06 · Analítica y Certificados',
    title: 'Dashboard en Tiempo Real, Excel y Certificados PDF',
    subtitle:
      'Monitorea asistencia frente a capacidad, descarga listados segmentados y emite certificados PDF únicamente a quienes ingresaron.',
    highlights: [
      'Gráficos de inscripciones por día e ingresos por hora.',
      'Exportación inmediata a XLSX y CSV (completos, asistentes y pendientes).',
      'Certificados de asistencia PDF firmados con código de verificación.',
    ],
    accent: 'from-indigo-950 to-slate-900',
    icon: BarChart3,
  },
];

export function PresentationDeck() {
  const [index, setIndex] = useState(0);
  const current = SLIDES[index];
  const Icon = current.icon;

  const prev = () => setIndex((i) => (i > 0 ? i - 1 : SLIDES.length - 1));
  const next = () => setIndex((i) => (i < SLIDES.length - 1 ? i + 1 : 0));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') prev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-3xl border border-slate-200 shadow-sm bg-white">
        <AnimatePresence mode="wait">
          <motion.div
            key={current.id}
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.25 }}
            className={`bg-gradient-to-br ${current.accent} text-white p-8 sm:p-12 min-h-[380px] flex flex-col justify-between`}
          >
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-xs font-medium tracking-wide backdrop-blur-xs">
                <Sparkles className="h-3.5 w-3.5 text-sky-300" />
                {current.tag}
              </span>
              <div className="h-12 w-12 rounded-2xl bg-white/10 flex items-center justify-center">
                <Icon className="h-6 w-6 text-sky-300" />
              </div>
            </div>

            <div className="my-6 space-y-4 max-w-3xl">
              <h2 className="text-2xl sm:text-4xl font-bold tracking-tight leading-tight">
                {current.title}
              </h2>
              <p className="text-slate-200 text-sm sm:text-base leading-relaxed">
                {current.subtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
              {current.highlights.map((item) => (
                <div
                  key={item}
                  className="bg-white/10 border border-white/10 rounded-2xl p-3.5 text-xs sm:text-sm text-slate-100 flex items-start gap-2.5"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Controls */}
        <div className="px-6 py-4 bg-white border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1.5">
            {SLIDES.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setIndex(idx)}
                aria-label={`Ir a diapositiva ${idx + 1}`}
                className={`h-2.5 rounded-full transition-all cursor-pointer ${
                  idx === index ? 'w-8 bg-slate-900' : 'w-2.5 bg-slate-300 hover:bg-slate-400'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 mr-2">
              Diapositiva {index + 1} de {SLIDES.length}
            </span>
            <Button size="sm" variant="outline" onClick={prev}>
              <ChevronLeft className="h-4 w-4" />
              Anterior
            </Button>
            <Button size="sm" variant="primary" onClick={next}>
              Siguiente
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Quick Architecture Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { icon: Users, label: 'Multi-Empresa', desc: 'Aislamiento RLS' },
          { icon: Lock, label: 'QR SHA-256', desc: 'Sin PII en el código' },
          { icon: ScanLine, label: 'PWA Móvil', desc: 'Cámara + Búsqueda' },
          { icon: BarChart3, label: 'Reportes', desc: 'Excel, CSV y PDF' },
        ].map((card) => {
          const CardIcon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center gap-3"
            >
              <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <CardIcon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">{card.label}</p>
                <p className="text-xs text-slate-500">{card.desc}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
