import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { motion } from 'motion/react';
import { ShieldCheck, ArrowRight, HelpCircle } from 'lucide-react';
import { supabase } from '@/services/supabase';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { KirmaLogo } from '@/components/KirmaLogo';

const loginSchema = z.object({
  email: z.string().email('Ingresa un correo válido'),
  password: z.string().min(6, 'Mínimo 6 caracteres'),
  fullName: z.string().optional(),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [serverError, setServerError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginFormValues) => {
    if (!supabase) return;
    setServerError(null);
    setInfoMessage(null);

    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });
      if (error) {
        setServerError('Credenciales inválidas o usuario no confirmado.');
        return;
      }
      navigate('/admin');
    } else {
      const { data, error } = await supabase.auth.signUp({
        email: values.email,
        password: values.password,
        options: {
          data: {
            full_name: values.fullName?.trim() || values.email.split('@')[0],
          },
        },
      });
      if (error) {
        setServerError(error.message);
        return;
      }
      if (data.session) {
        navigate('/admin');
      } else {
        setInfoMessage(
          'Cuenta creada. Revisa tu correo electrónico para confirmar tu cuenta antes de iniciar sesión.'
        );
        setMode('login');
      }
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left branding panel */}
      <div className="lg:w-1/2 bg-gradient-to-br from-[#071E3D] via-[#0B2D5B] to-[#005B96] text-white p-8 lg:p-16 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute -bottom-24 -right-24 h-72 w-72 rounded-full bg-[#5BB718]/15 blur-3xl pointer-events-none" />
        <div className="relative z-10">
          <KirmaLogo size="lg" darkBackground showTagline />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="my-12 lg:my-0 max-w-md space-y-5 relative z-10"
        >
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-[#9BE552] text-xs font-medium border border-white/15">
            <ShieldCheck className="h-3.5 w-3.5" />
            INNOVACIÓN • CIRCULARIDAD • VIDA
          </span>
          <h1 className="text-3xl lg:text-4xl font-bold tracking-tight leading-tight">
            Inscripciones, acreditación digital y control de acceso en tiempo real.
          </h1>
          <p className="text-slate-200 text-sm leading-relaxed">
            Gestiona múltiples eventos con identidad visual independiente, códigos QR criptográficos de un solo uso y analítica en vivo.
          </p>
        </motion.div>

        <p className="text-xs text-slate-300/80 relative z-10">
          KIRMA Tecnología Regenerativa · Seguridad multi-tenant con Row Level Security y validación atómica.
        </p>
      </div>

      {/* Right form panel */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 shadow-xs"
        >
          <div className="mb-6">
            <h2 className="text-xl font-semibold text-slate-900">
              {mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta organizadora'}
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              {mode === 'login'
                ? 'Accede al panel de tu organización o módulo de escaneo.'
                : 'Regístrate para crear tu primera organización y evento.'}
            </p>
          </div>

          {serverError && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {serverError}
            </div>
          )}

          {infoMessage && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">
              {infoMessage}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {mode === 'register' && (
              <Input
                label="Nombre completo"
                placeholder="Ej. Laura Martínez"
                {...register('fullName')}
                error={errors.fullName?.message}
              />
            )}

            <Input
              label="Correo electrónico"
              type="email"
              placeholder="nombre@empresa.com"
              required
              {...register('email')}
              error={errors.email?.message}
            />

            <Input
              label="Contraseña"
              type="password"
              placeholder="••••••••"
              required
              {...register('password')}
              error={errors.password?.message}
            />

            <Button type="submit" className="w-full" loading={isSubmitting}>
              {mode === 'login' ? 'Ingresar a la plataforma' : 'Crear cuenta'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 text-center text-sm text-slate-600">
            {mode === 'login' ? (
              <>
                ¿No tienes cuenta?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setServerError(null);
                  }}
                  className="text-blue-600 font-medium hover:underline cursor-pointer"
                >
                  Regístrate aquí
                </button>
              </>
            ) : (
              <>
                ¿Ya tienes cuenta?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setServerError(null);
                  }}
                  className="text-blue-600 font-medium hover:underline cursor-pointer"
                >
                  Inicia sesión
                </button>
              </>
            )}
          </div>

          <div className="mt-4 text-center">
            <Link
              to="/ayuda"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              Ver presentación de la plataforma y centro de ayuda
            </Link>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
