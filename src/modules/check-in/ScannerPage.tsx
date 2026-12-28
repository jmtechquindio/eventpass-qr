import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  RefreshCw,
  Search,
  UserCheck,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/services/supabase';
import type { CheckInResponse, EventRecord, RegistrationWithAttendee } from '@/types/domain';
import { formatDateTime, getCategoryStyle } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Input';

export function ScannerPage() {
  const { activeOrg } = useAuth();
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);

  // Camera state
  const [scanning, setScanning] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const processingRef = useRef(false);

  // Validation feedback
  const [lastResult, setLastResult] = useState<CheckInResponse | null>(null);
  const [validating, setValidating] = useState(false);

  // Manual lookup state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<RegistrationWithAttendee[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!supabase || !activeOrg) return;
    supabase
      .from('events')
      .select('*')
      .eq('organization_id', activeOrg.id)
      .in('status', ['published', 'active'])
      .order('starts_at', { ascending: false })
      .then(({ data }) => {
        const list = (data as EventRecord[]) || [];
        setEvents(list);
        if (list.length > 0 && !selectedEventId) {
          setSelectedEventId(list[0].id);
        }
      });
  }, [activeOrg?.id]);

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        scannerRef.current.clear();
      } catch {
        // Ignore cleanup error
      }
      scannerRef.current = null;
    }
    setScanning(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const validateToken = async (rawToken: string) => {
    if (!supabase || !selectedEventId || processingRef.current) return;
    if (!navigator.onLine) {
      setLastResult({
        status: 'red',
        code: 'OFFLINE',
        message: 'Sin conexión a internet. Se requiere conexión con el servidor para validar ingresos.',
      });
      return;
    }

    processingRef.current = true;
    setValidating(true);

    try {
      const { data, error } = await supabase.rpc('validate_and_checkin_qr', {
        p_event_id: selectedEventId,
        p_raw_token: rawToken,
        p_device_info: navigator.userAgent.slice(0, 120),
      });

      if (error) {
        setLastResult({
          status: 'red',
          code: 'SERVER_ERROR',
          message: error.message,
        });
        navigator.vibrate?.([120, 60, 120]);
      } else {
        const res = data as CheckInResponse;
        setLastResult(res);
        if (res.status === 'green') navigator.vibrate?.(80);
        else navigator.vibrate?.([120, 60, 120]);
      }
    } finally {
      setValidating(false);
      // Cooldown to avoid duplicate rapid-fire scans of the same frame
      setTimeout(() => {
        processingRef.current = false;
      }, 2200);
    }
  };

  const startCamera = async (mode: 'environment' | 'user' = facingMode) => {
    setCameraError(null);
    if (scannerRef.current) {
      await stopCamera();
    }

    if (!window.isSecureContext) {
      setCameraError('La cámara requiere conexión segura (HTTPS). Abre la aplicación mediante HTTPS.');
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Este navegador o vista embebida no soporta acceso a cámara. Ábrelo en Chrome/Safari o usa Búsqueda Manual.');
      return;
    }

    const onDecode = (decodedText: string) => {
      validateToken(decodedText);
    };
    const onIgnore = () => {};
    const config = { fps: 10, qrbox: { width: 240, height: 240 } };

    try {
      const qr = new Html5Qrcode('qr-reader-container');
      scannerRef.current = qr;

      try {
        await qr.start({ facingMode: mode }, config, onDecode, onIgnore);
      } catch (primaryErr) {
        // Small delay so Android camera HAL releases any failed handle before fallback
        await new Promise((r) => setTimeout(r, 350));
        const cameras = await Html5Qrcode.getCameras().catch(() => []);
        if (cameras.length > 0) {
          const preferred =
            mode === 'environment'
              ? cameras.find((c) => /back|rear|environment|trasera/i.test(c.label)) || cameras[0]
              : cameras.find((c) => /front|user|integrated|webcam|frontal/i.test(c.label)) || cameras[0];
          await qr.start(preferred.id, config, onDecode, onIgnore);
        } else {
          throw primaryErr;
        }
      }

      setScanning(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const name = err instanceof Error ? err.name : '';
      if (/NotAllowed|Permission/i.test(name + msg)) {
        setCameraError(
          'Permiso de cámara denegado. Haz clic en el ícono de candado/cámara junto a la URL del navegador para permitir la cámara, o usa Búsqueda Manual.'
        );
      } else if (/NotFound|DevicesNotFound|Requested device not found/i.test(name + msg)) {
        setCameraError(
          'No se detectó ninguna cámara disponible en este dispositivo. Usa Búsqueda Manual para registrar ingresos.'
        );
      } else if (/NotReadable|TrackStartError/i.test(name + msg)) {
        setCameraError(
          'La cámara está siendo usada por otra aplicación. Ciérrala e intenta de nuevo, o usa Búsqueda Manual.'
        );
      } else {
        setCameraError(
          `No se pudo iniciar la cámara (${msg}). Verifica los permisos del navegador o usa Búsqueda Manual.`
        );
      }
      setScanning(false);
      console.error(err);
    }
  };

  const toggleCameraFacing = async () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (scanning) {
      await startCamera(next);
    }
  };

  const handlePhotoQrScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedEventId) return;
    setCameraError(null);
    try {
      const qr = new Html5Qrcode('qr-reader-container');
      const decodedText = await qr.scanFile(file, false);
      qr.clear();
      await validateToken(decodedText);
    } catch {
      setCameraError(
        'No se detectó un código QR claro en la foto. Acerca la cámara al código e intenta de nuevo o usa Búsqueda Manual.'
      );
    }
  };

  const handleManualSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !selectedEventId || !searchQuery.trim()) return;
    setSearching(true);
    const term = searchQuery.trim().replace(/[,%()]/g, '');

    // Run parallel server-side searches across attendee fields and registration_code
    const [byAttendee, byCode] = await Promise.all([
      supabase
        .from('registrations')
        .select('*, attendees!inner(*)')
        .eq('event_id', selectedEventId)
        .neq('status', 'cancelled')
        .or(
          `first_name.ilike.%${term}%,last_name.ilike.%${term}%,document_number.ilike.%${term}%,email.ilike.%${term}%`,
          { referencedTable: 'attendees' }
        )
        .limit(30),
      supabase
        .from('registrations')
        .select('*, attendees(*)')
        .eq('event_id', selectedEventId)
        .neq('status', 'cancelled')
        .ilike('registration_code', `%${term}%`)
        .limit(20),
    ]);

    const merged = new Map<string, RegistrationWithAttendee>();
    for (const row of (byAttendee.data as unknown as RegistrationWithAttendee[]) || []) {
      merged.set(row.id, row);
    }
    for (const row of (byCode.data as unknown as RegistrationWithAttendee[]) || []) {
      merged.set(row.id, row);
    }

    setSearchResults(Array.from(merged.values()));
    setSearching(false);
  };

  const handleManualCheckIn = async (registrationId: string) => {
    if (!supabase || !selectedEventId) return;
    if (!navigator.onLine) {
      setLastResult({
        status: 'red',
        code: 'OFFLINE',
        message: 'Sin conexión a internet. No es posible validar ingresos sin servidor.',
      });
      return;
    }

    setValidating(true);
    const { data, error } = await supabase.rpc('manual_checkin_registration', {
      p_event_id: selectedEventId,
      p_registration_id: registrationId,
      p_device_info: navigator.userAgent.slice(0, 120),
    });
    setValidating(false);

    if (error) {
      setLastResult({ status: 'red', code: 'SERVER_ERROR', message: error.message });
      navigator.vibrate?.([120, 60, 120]);
    } else {
      const res = data as CheckInResponse;
      setLastResult(res);
      if (res.status === 'green') {
        navigator.vibrate?.(80);
        setSearchResults((prev) =>
          prev.map((item) =>
            item.id === registrationId ? { ...item, checked_in_at: new Date().toISOString() } : item
          )
        );
      } else {
        navigator.vibrate?.([120, 60, 120]);
      }
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Control de Acceso QR</h1>
          <p className="text-sm text-slate-500 mt-1">
            Validación atómica en tiempo real contra el servidor.
          </p>
        </div>

        <div className="w-full sm:w-72">
          <Select
            value={selectedEventId}
            onChange={(e) => {
              setSelectedEventId(e.target.value);
              setLastResult(null);
              setSearchResults([]);
            }}
          >
            {events.length === 0 ? (
              <option value="">Sin eventos publicados/activos</option>
            ) : (
              events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}
                </option>
              ))
            )}
          </Select>
        </div>
      </div>

      {!isOnline && (
        <div className="p-4 rounded-2xl bg-rose-600 text-white flex items-center gap-3 shadow-sm">
          <WifiOff className="h-5 w-5 shrink-0" />
          <div className="text-sm">
            <strong className="block">Sin conexión al servidor</strong>
            <span>
              La validación de accesos está bloqueada hasta restablecer la conexión a internet.
            </span>
          </div>
        </div>
      )}

      {/* Validation Status Banner */}
      <AnimatePresence mode="wait">
        {lastResult && (
          <motion.div
            key={`${lastResult.code}-${lastResult.checked_in_at || lastResult.first_checkin_at || Date.now()}`}
            initial={{ opacity: 0, scale: 0.96, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className={`p-5 rounded-2xl border-2 shadow-sm flex items-start gap-4 ${
              lastResult.status === 'green'
                ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
                : lastResult.status === 'yellow'
                ? 'bg-amber-50 border-amber-500 text-amber-950'
                : 'bg-rose-50 border-rose-500 text-rose-950'
            }`}
          >
            {lastResult.status === 'green' ? (
              <CheckCircle2 className="h-8 w-8 text-emerald-600 shrink-0 mt-0.5" />
            ) : lastResult.status === 'yellow' ? (
              <AlertTriangle className="h-8 w-8 text-amber-600 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="h-8 w-8 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 flex-1">
              <h2 className="text-lg font-bold tracking-tight">{lastResult.message}</h2>
              {lastResult.attendee && (
                <div className="text-sm space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{lastResult.attendee.full_name}</p>
                    {lastResult.attendee.category && (
                      <span
                        className={`text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${
                          getCategoryStyle(lastResult.attendee.category).badge
                        }`}
                      >
                        {lastResult.attendee.category}
                      </span>
                    )}
                  </div>
                  <p className="opacity-80">
                    Doc: {lastResult.attendee.document || lastResult.attendee.document_number}
                    {lastResult.attendee.company ? ` · ${lastResult.attendee.company}` : ''}
                  </p>
                </div>
              )}
              {lastResult.first_checkin_at && (
                <p className="text-xs font-semibold pt-1">
                  Primer ingreso registrado: {formatDateTime(lastResult.first_checkin_at)}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Camera Scanner */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Camera className="h-5 w-5 text-blue-600" />
              Escáner de Cámara
            </CardTitle>
            <CardDescription>
              Apunta la cámara al código QR de la acreditación digital.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="relative w-full min-h-[260px] bg-slate-900 rounded-2xl overflow-hidden">
              <div id="qr-reader-container" className="w-full min-h-[260px]" />
              {!scanning && (
                <div className="absolute inset-0 flex items-center justify-center text-slate-400 text-xs pointer-events-none">
                  Cámara en espera
                </div>
              )}
            </div>

            {cameraError && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                {cameraError}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {!scanning ? (
                <Button
                  type="button"
                  onClick={() => startCamera()}
                  disabled={!selectedEventId || !isOnline}
                  className="flex-1"
                >
                  <Camera className="h-4 w-4" />
                  Iniciar Escáner
                </Button>
              ) : (
                <Button type="button" variant="danger" onClick={stopCamera} className="flex-1">
                  <CameraOff className="h-4 w-4" />
                  Detener
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={toggleCameraFacing}
                title="Cambiar cámara frontal/trasera"
              >
                <RefreshCw className="h-4 w-4" />
                {facingMode === 'environment' ? 'Trasera' : 'Frontal'}
              </Button>

              <label
                className={`inline-flex items-center justify-center gap-2 font-medium h-10 px-4 text-sm rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-all cursor-pointer ${
                  !selectedEventId || !isOnline ? 'opacity-50 pointer-events-none' : ''
                }`}
                title="Abrir cámara nativa del celular para tomar foto al QR"
              >
                <Camera className="h-4 w-4 text-[#0077C8]" />
                Foto QR
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  disabled={!selectedEventId || !isOnline}
                  onChange={handlePhotoQrScan}
                />
              </label>
            </div>
          </CardContent>
        </Card>

        {/* Manual Lookup */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Search className="h-5 w-5 text-blue-600" />
              Búsqueda Manual
            </CardTitle>
            <CardDescription>
              Busca por número de documento, nombre o código de inscripción.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleManualSearch} className="flex gap-2">
              <Input
                placeholder="Documento, nombre o REG-..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <Button type="submit" loading={searching} disabled={!selectedEventId}>
                Buscar
              </Button>
            </form>

            <div className="divide-y divide-slate-100 max-h-[280px] overflow-y-auto">
              {searchResults.map((r) => {
                const selectedEv = events.find((e) => e.id === selectedEventId);
                const isDailyRecurring = Boolean(
                  selectedEv?.is_recurring && selectedEv?.allow_multiple_checkins
                );
                const checkedInToday =
                  Boolean(r.checked_in_at) &&
                  new Date(r.checked_in_at!).toISOString().slice(0, 10) ===
                    new Date().toISOString().slice(0, 10);
                const blockManual = isDailyRecurring ? checkedInToday : Boolean(r.checked_in_at);

                return (
                  <div key={r.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {r.attendees.first_name} {r.attendees.last_name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {r.attendees.document_type} {r.attendees.document_number} · {r.registration_code}
                      </p>
                    </div>
                    {blockManual ? (
                      <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full shrink-0">
                        {isDailyRecurring ? 'Ingresó hoy' : 'Ingresó'}
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={validating}
                        disabled={!isOnline}
                        onClick={() => handleManualCheckIn(r.id)}
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        {isDailyRecurring && r.checked_in_at ? 'Registrar Hoy' : 'Registrar'}
                      </Button>
                    )}
                  </div>
                );
              })}
              {searchResults.length === 0 && searchQuery && !searching && (
                <p className="text-xs text-slate-500 text-center py-6">
                  No se encontraron asistentes con ese criterio.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
