import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Award,
  CalendarDays,
  CheckCircle2,
  HelpCircle,
  IdCard,
  LogIn,
  MapPin,
  QrCode,
  Search,
  Users,
} from 'lucide-react';
import { supabase } from '@/services/supabase';
import { KirmaLogo } from '@/components/KirmaLogo';
import type { TemplateTextLayout } from '@/types/domain';
import { formatDateOnly } from '@/utils/format';
import {
  generateCarnetPdf,
  generateDiplomaPdf,
} from '@/modules/certificates/pdfTemplates';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';

interface PublicEventSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  starts_at: string;
  schedule_text: string | null;
  location: string | null;
  max_capacity: number;
  remaining_capacity: number;
  organizer_display_name: string | null;
  logo_url: string | null;
  cover_image_url: string | null;
  primary_color: string | null;
  secondary_color: string | null;
}

interface PassLookupResult {
  found: boolean;
  message?: string;
  checked_in?: boolean;
  checked_in_at?: string | null;
  registration_code?: string;
  category?: string;
  attendee?: {
    first_name: string;
    last_name: string;
    document_type: string;
    document_number: string;
    company?: string | null;
    job_title?: string | null;
  };
  event?: {
    name: string;
    starts_at: string;
    location: string | null;
    attendance_only?: boolean;
    certificate_enabled: boolean;
    diploma_enabled?: boolean;
    carnet_enabled?: boolean;
    certificate_signer_name: string | null;
    certificate_signer_title: string | null;
    diploma_template_url?: string | null;
    carnet_template_url?: string | null;
    diploma_layout?: TemplateTextLayout;
    carnet_layout?: TemplateTextLayout;
  };
  branding?: {
    organizer_display_name: string | null;
    primary_color: string;
    secondary_color: string;
  };
}

export function PublicHomePage() {
  const [events, setEvents] = useState<PublicEventSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'register' | 'documents'>('register');

  // Diploma/Carnet lookup
  const [regCode, setRegCode] = useState('');
  const [docNumber, setDocNumber] = useState('');
  const [searchingPass, setSearchingPass] = useState(false);
  const [passResult, setPassResult] = useState<PassLookupResult | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  useEffect(() => {
    const loadEvents = async () => {
      if (!supabase) {
        setLoading(false);
        return;
      }
      const { data } = await supabase.rpc('get_public_events');
      if (Array.isArray(data)) {
        setEvents(data as PublicEventSummary[]);
      }
      setLoading(false);
    };
    loadEvents();
  }, []);

  const handleLookupPass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !regCode.trim() || !docNumber.trim()) return;
    setSearchingPass(true);
    setLookupError(null);
    setPassResult(null);

    const { data, error } = await supabase.rpc('get_confirmed_attendee_pass', {
      p_registration_code: regCode.trim(),
      p_document_number: docNumber.trim(),
    });

    setSearchingPass(false);
    if (error) {
      setLookupError(error.message);
      return;
    }
    setPassResult(data as PassLookupResult);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Navbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <KirmaLogo size="md" showTagline />
          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              to="/ayuda"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0B2D5B] px-2.5 py-1.5 rounded-lg hover:bg-slate-100"
            >
              <HelpCircle className="h-4 w-4" />
              Ayuda
            </Link>
            <Link to="/login">
              <Button size="sm" variant="primary">
                <LogIn className="h-3.5 w-3.5" />
                Organizadores / Escáner
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="bg-gradient-to-br from-[#071E3D] via-[#0B2D5B] to-[#0077C8] text-white py-12 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-2xl space-y-4"
          >
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-[#9BE552] text-xs font-medium border border-white/15">
              <QrCode className="h-3.5 w-3.5" />
              Registro de Asistentes y Acreditación Digital
            </span>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight">
              Regístrate al evento, obtén tu código QR y descarga tu certificado.
            </h1>
            <p className="text-slate-200 text-sm sm:text-base">
              Selecciona un evento disponible para completar tu inscripción y recibir tu código QR único, o consulta tu Diploma y Carnet después de confirmar asistencia en puerta.
            </p>
          </motion.div>

          <div className="flex flex-wrap gap-2 bg-white/10 p-1.5 rounded-2xl border border-white/15 self-start">
            <button
              type="button"
              onClick={() => setActiveTab('register')}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'register'
                  ? 'bg-white text-[#0B2D5B] shadow-xs'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              1. Registrarme a un Evento
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('documents')}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'documents'
                  ? 'bg-white text-[#0B2D5B] shadow-xs'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              2. Mi Diploma o Carnet
            </button>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8">
        {activeTab === 'register' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-[#0B2D5B]">Eventos con Registro Abierto</h2>
              <span className="text-xs text-slate-500">{events.length} disponibles</span>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-64 bg-white rounded-2xl border border-slate-200 animate-pulse" />
                ))}
              </div>
            ) : events.length === 0 ? (
              <Card>
                <CardContent className="py-14 text-center space-y-4">
                  <CalendarDays className="h-11 w-11 text-slate-300 mx-auto" />
                  <div>
                    <h3 className="text-base font-semibold text-[#0B2D5B]">
                      No hay eventos publicados en este momento
                    </h3>
                    <p className="text-sm text-slate-500 max-w-md mx-auto mt-1">
                      Si eres el organizador, inicia sesión para crear un evento y cambiar su estado a <strong>Publicado</strong>; aparecerá aquí automáticamente para que los asistentes se registren.
                    </p>
                  </div>
                  <Link to="/login">
                    <Button variant="primary">
                      <LogIn className="h-4 w-4" />
                      Ir al Panel de Organizadores
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {events.map((ev) => {
                  const primary = ev.primary_color || '#0B2D5B';
                  const secondary = ev.secondary_color || '#0077C8';
                  const full = ev.remaining_capacity <= 0;
                  return (
                    <Card key={ev.id} className="overflow-hidden flex flex-col justify-between hover:shadow-md transition-shadow">
                      <div>
                        {ev.cover_image_url ? (
                          <img src={ev.cover_image_url} alt={ev.name} className="h-36 w-full object-cover" />
                        ) : (
                          <div
                            className="h-24 w-full"
                            style={{ background: `linear-gradient(135deg, ${primary}, ${secondary})` }}
                          />
                        )}
                        <CardContent className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                              {ev.organizer_display_name || 'Evento Oficial'}
                            </span>
                            <Badge className={full ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700'}>
                              {full ? 'Cupos agotados' : `${ev.remaining_capacity} cupos`}
                            </Badge>
                          </div>

                          <h3 className="text-lg font-bold text-[#0B2D5B] line-clamp-2">{ev.name}</h3>
                          {ev.description && (
                            <p className="text-xs text-slate-500 line-clamp-2">{ev.description}</p>
                          )}

                          <div className="space-y-1 text-xs text-slate-600 pt-1">
                            <p className="flex items-center gap-1.5">
                              <CalendarDays className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              {formatDateOnly(ev.starts_at)}
                              {ev.schedule_text ? ` · ${ev.schedule_text}` : ''}
                            </p>
                            {ev.location && (
                              <p className="flex items-center gap-1.5">
                                <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                <span className="truncate">{ev.location}</span>
                              </p>
                            )}
                            <p className="flex items-center gap-1.5">
                              <Users className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              Capacidad: {ev.max_capacity} personas
                            </p>
                          </div>
                        </CardContent>
                      </div>

                      <div className="px-6 pb-5">
                        <Link to={`/registro/${ev.slug}`}>
                          <Button className="w-full" disabled={full}>
                            {full ? 'Registro Cerrado' : 'Registrarme y Obtener QR'}
                            {!full && <ArrowRight className="h-4 w-4" />}
                          </Button>
                        </Link>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'documents' && (
          <div className="max-w-xl mx-auto space-y-6">
            <Card>
              <CardContent className="p-6 space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-[#0B2D5B]">
                    Descargar Diploma de Asistencia o Carnet
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Disponible únicamente después de que el personal en puerta haya escaneado tu código QR y confirmado tu asistencia.
                  </p>
                </div>

                <form onSubmit={handleLookupPass} className="space-y-3">
                  <Input
                    label="Código de inscripción"
                    placeholder="Ej. REG-2612-XXXXXX"
                    required
                    value={regCode}
                    onChange={(e) => setRegCode(e.target.value)}
                  />
                  <Input
                    label="Número de documento"
                    placeholder="Ej. 1094555666"
                    required
                    value={docNumber}
                    onChange={(e) => setDocNumber(e.target.value)}
                  />
                  <Button type="submit" className="w-full" loading={searchingPass}>
                    <Search className="h-4 w-4" />
                    Consultar Estado de Asistencia
                  </Button>
                </form>

                {lookupError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                    {lookupError}
                  </div>
                )}

                {passResult && !passResult.found && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                    {passResult.message}
                  </div>
                )}

                {passResult && passResult.found && passResult.attendee && passResult.event && (
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#0B2D5B]">
                          {passResult.attendee.first_name} {passResult.attendee.last_name}
                        </p>
                        <p className="text-xs text-slate-500">{passResult.event.name}</p>
                      </div>
                      <Badge
                        className={
                          passResult.checked_in
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-700'
                        }
                      >
                        {passResult.checked_in ? 'Asistencia Confirmada' : 'Pendiente de Escaneo'}
                      </Badge>
                    </div>

                    {!passResult.checked_in ? (
                      <p className="text-xs text-slate-600">
                        Tu inscripción está confirmada, pero aún no registras ingreso por QR en el evento.
                      </p>
                    ) : passResult.event.attendance_only || !passResult.event.certificate_enabled ? (
                      <p className="text-xs text-slate-600">
                        Tu asistencia fue confirmada. Este evento está configurado únicamente para registro de asistencia (sin descarga de diploma ni carnet).
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {(passResult.event.diploma_enabled ?? passResult.event.certificate_enabled) && (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() =>
                              generateDiplomaPdf({
                                eventName: passResult.event!.name,
                                startsAt: passResult.event!.starts_at,
                                location: passResult.event!.location,
                                organizerName: passResult.branding?.organizer_display_name ?? null,
                                primaryColor: passResult.branding?.primary_color || '#0B2D5B',
                                secondaryColor: passResult.branding?.secondary_color || '#0077C8',
                                signerName: passResult.event!.certificate_signer_name,
                                signerTitle: passResult.event!.certificate_signer_title,
                                registrationCode: passResult.registration_code!,
                                category: passResult.category || 'General',
                                diplomaTemplateUrl: passResult.event!.diploma_template_url,
                                carnetTemplateUrl: passResult.event!.carnet_template_url,
                                diplomaLayout: passResult.event!.diploma_layout,
                                carnetLayout: passResult.event!.carnet_layout,
                                attendee: passResult.attendee!,
                              })
                            }
                          >
                            <Award className="h-4 w-4" />
                            Descargar Diploma PDF
                          </Button>
                        )}
                        {(passResult.event.carnet_enabled ?? passResult.event.certificate_enabled) && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              generateCarnetPdf({
                                eventName: passResult.event!.name,
                                startsAt: passResult.event!.starts_at,
                                location: passResult.event!.location,
                                organizerName: passResult.branding?.organizer_display_name ?? null,
                                primaryColor: passResult.branding?.primary_color || '#0B2D5B',
                                secondaryColor: passResult.branding?.secondary_color || '#0077C8',
                                signerName: passResult.event!.certificate_signer_name,
                                signerTitle: passResult.event!.certificate_signer_title,
                                registrationCode: passResult.registration_code!,
                                category: passResult.category || 'General',
                                diplomaTemplateUrl: passResult.event!.diploma_template_url,
                                carnetTemplateUrl: passResult.event!.carnet_template_url,
                                diplomaLayout: passResult.event!.diploma_layout,
                                carnetLayout: passResult.event!.carnet_layout,
                                attendee: passResult.attendee!,
                              })
                            }
                          >
                            <IdCard className="h-4 w-4" />
                            Descargar Carnet PDF
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
              <CheckCircle2 className="h-4 w-4 text-[#5BB718]" />
              Validación en tiempo real respaldada por KIRMA · EventPass QR
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
