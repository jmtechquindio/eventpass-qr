import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  HelpCircle,
  Presentation,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { PresentationDeck } from '@/modules/help/PresentationDeck';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';

interface FaqItem {
  q: string;
  a: string;
  category: string;
}

const FAQS: FaqItem[] = [
  {
    category: 'Registro y QR',
    q: '¿Qué información contiene el código QR del asistente?',
    a: 'Únicamente un token aleatorio criptográficamente seguro de 256 bits. No incluye nombre, documento ni correo electrónico. El servidor almacena solo el hash SHA-256.',
  },
  {
    category: 'Control de Acceso',
    q: '¿Qué ocurre si intentan escanear el mismo QR dos veces o desde dos celulares al mismo tiempo?',
    a: 'La función transaccional en PostgreSQL bloquea la credencial (FOR UPDATE). Solo el primer escaneo obtiene estado VERDE; el segundo recibe estado ROJO con el mensaje "ESTE ASISTENTE YA FUE REGISTRADO" y la fecha/hora del primer ingreso.',
  },
  {
    category: 'Control de Acceso',
    q: '¿Puedo validar ingresos si se cae el internet en la puerta?',
    a: 'No. Por seguridad, el escáner exige conexión con el servidor para evitar ingresos duplicados o falsos positivos. Si no hay conexión, la app informa claramente que se requiere internet.',
  },
  {
    category: 'Control de Acceso',
    q: '¿Qué hago si la cámara no tiene permisos o falla en un dispositivo?',
    a: 'Usa el panel "Búsqueda Manual" en la misma pantalla de Control de Acceso para buscar por número de documento, nombre o código de inscripción y registrar el ingreso.',
  },
  {
    category: 'Eventos y Branding',
    q: '¿Cómo publico un evento para que los asistentes se inscriban?',
    a: 'En la gestión del evento, cambia el estado de "Borrador" a "Publicado" o "Activo" y comparte el enlace /registro/<slug>. La página pública mostrará únicamente la identidad visual de ese evento.',
  },
  {
    category: 'Importación y Certificados',
    q: '¿Quiénes pueden recibir Certificado de Asistencia en PDF?',
    a: 'Solo los asistentes que tengan al menos un ingreso verificado (check-in en estado VERDE), no basta con estar inscrito.',
  },
  {
    category: 'Privacidad',
    q: '¿Cómo se cumple la Ley 1581 de 2012 de protección de datos?',
    a: 'Cada formulario público incluye aviso de privacidad configurable y autorización expresa obligatoria. Además, desde la ficha de cada asistente el administrador puede anonimizar sus datos personales.',
  },
];

export function HelpPage({ isPublic = false }: { isPublic?: boolean }) {
  const [tab, setTab] = useState<'presentation' | 'guides' | 'faq'>('presentation');
  const [search, setSearch] = useState('');

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return FAQS;
    return FAQS.filter(
      (f) =>
        f.q.toLowerCase().includes(q) ||
        f.a.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
    );
  }, [search]);

  return (
    <div className={isPublic ? 'min-h-screen bg-slate-50 py-8 px-4 sm:px-8' : 'space-y-6'}>
      <div className={isPublic ? 'max-w-6xl mx-auto space-y-6' : 'space-y-6'}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            {isPublic && (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-2"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Volver al inicio de sesión
              </Link>
            )}
            <h1 className="text-2xl font-bold text-slate-900">
              Centro de Ayuda y Presentación
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Presentación ejecutiva de EventPass QR, guías operativas por rol y preguntas frecuentes.
            </p>
          </div>

          <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200 self-start">
            <button
              type="button"
              onClick={() => setTab('presentation')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                tab === 'presentation'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Presentation className="h-3.5 w-3.5" />
              Presentación
            </button>
            <button
              type="button"
              onClick={() => setTab('guides')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                tab === 'guides' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Guías de Uso
            </button>
            <button
              type="button"
              onClick={() => setTab('faq')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                tab === 'faq' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <HelpCircle className="h-3.5 w-3.5" />
              Preguntas Frecuentes
            </button>
          </div>
        </div>

        {tab === 'presentation' && <PresentationDeck />}

        {tab === 'guides' && (
          <div className="space-y-6">
            {/* Workflow steps */}
            <Card>
              <CardHeader>
                <CardTitle>Flujo Completo de Operación (Paso a Paso)</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    step: '1. Organización y Evento',
                    desc: 'Crea tu organización, sube su logotipo e invita a tu equipo. Luego crea el evento definiendo fechas, lugar y capacidad máxima.',
                  },
                  {
                    step: '2. Branding y Formulario',
                    desc: 'Personaliza colores, portada y textos. Activa/desactiva campos, agrega preguntas personalizadas y cambia el estado a "Publicado".',
                  },
                  {
                    step: '3. Inscripción y QR',
                    desc: 'Comparte /registro/<slug> o importa asistentes desde Excel/CSV. Cada registro genera su QR único y acreditación PDF descargable.',
                  },
                  {
                    step: '4. Control de Acceso',
                    desc: 'El personal de puerta abre Control de Acceso desde celular o tableta, escanea el QR o busca por documento.',
                  },
                  {
                    step: '5. Analítica y Reportes',
                    desc: 'Consulta inscritos, ingresos por hora y ocupación en tiempo real. Exporta listados a Excel (.xlsx) o CSV.',
                  },
                  {
                    step: '6. Certificados PDF',
                    desc: 'Habilita la emisión de certificados y descárgalos únicamente para asistentes con ingreso verificado.',
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5"
                  >
                    <p className="text-sm font-semibold text-slate-900">{item.step}</p>
                    <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Traffic light guide */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-blue-600" />
                  Semáforo de Validación en Puerta
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-1.5">
                  <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
                    <CheckCircle2 className="h-4 w-4" />
                    VERDE — Acceso Autorizado
                  </div>
                  <p className="text-xs text-emerald-700">
                    Código válido y primer ingreso registrado con fecha, hora y usuario operador.
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-1.5">
                  <div className="flex items-center gap-2 text-amber-800 font-semibold text-sm">
                    <AlertTriangle className="h-4 w-4" />
                    AMARILLO — Revisión Requerida
                  </div>
                  <p className="text-xs text-amber-700">
                    Código válido pero la inscripción está marcada para validación administrativa.
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 space-y-1.5">
                  <div className="flex items-center gap-2 text-rose-800 font-semibold text-sm">
                    <XCircle className="h-4 w-4" />
                    ROJO — Acceso Denegado
                  </div>
                  <p className="text-xs text-rose-700">
                    QR inválido, inscripción cancelada o código ya utilizado (muestra hora del primer ingreso).
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {tab === 'faq' && (
          <div className="space-y-4">
            <div className="relative max-w-md">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar en preguntas frecuentes..."
                className="w-full h-10 pl-10 pr-4 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredFaqs.map((item) => (
                <Card key={item.q}>
                  <CardContent className="p-5 space-y-2">
                    <Badge className="bg-blue-50 text-blue-700 border-blue-200">
                      {item.category}
                    </Badge>
                    <h3 className="text-sm font-semibold text-slate-900">{item.q}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{item.a}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
