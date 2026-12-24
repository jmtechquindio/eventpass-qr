import { AlertTriangle, Database, Terminal } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/Card';

export function SupabaseConfigBanner() {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <Card className="max-w-xl w-full border-amber-200">
        <CardContent className="space-y-5">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                Configuración de Supabase requerida
              </h1>
              <p className="text-sm text-slate-500">
                La aplicación no utiliza datos simulados. Conecta tu proyecto Supabase real para comenzar.
              </p>
            </div>
          </div>

          <div className="bg-slate-900 text-slate-100 rounded-xl p-4 text-xs font-mono space-y-1.5 overflow-x-auto">
            <div className="flex items-center gap-2 text-slate-400 mb-2">
              <Terminal className="h-3.5 w-3.5" />
              <span>.env</span>
            </div>
            <p>VITE_SUPABASE_URL=https://tu-proyecto.supabase.co</p>
            <p>VITE_SUPABASE_ANON_KEY=tu-anon-key</p>
          </div>

          <div className="space-y-2 text-sm text-slate-600">
            <div className="flex items-start gap-2">
              <Database className="h-4 w-4 text-blue-600 mt-0.5 shrink-0" />
              <p>
                Ejecuta las migraciones SQL ubicadas en{' '}
                <code className="px-1.5 py-0.5 bg-slate-100 rounded text-xs">supabase/migrations/</code>{' '}
                en orden (`0001`, `0002`, `0003`) dentro del SQL Editor de Supabase o mediante CLI.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
