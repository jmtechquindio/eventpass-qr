# Guía de Despliegue a Producción — EventPass QR

## 1. Preparación de Supabase
1. Crea un proyecto en [Supabase](https://supabase.com).
2. En **SQL Editor**, ejecuta las migraciones en orden estricto:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_policies.sql`
   - `supabase/migrations/0003_rpc_functions.sql`
3. En **Storage**, verifica que el bucket `event-assets` exista con las políticas de lectura pública y escritura autenticada definidas en `0002_rls_policies.sql`.
4. En **Authentication → Providers**, habilita Email/Password (y desactiva confirmaciones si deseas pruebas inmediatas o configura SMTP propio).

## 2. Edge Function de Correo (`send-accreditation-email`)
Despliega la función y configura los secretos en el servidor (nunca en el frontend):
```bash
supabase functions deploy send-accreditation-email
supabase secrets set RESEND_API_KEY=re_xxxxxxxx EMAIL_FROM=acreditaciones@tudominio.com
```
> Si `RESEND_API_KEY` no está configurada, la función registra el estado `provider_not_configured` en `email_notifications` sin simular envíos exitosos.

## 3. Despliegue del Frontend (Vercel / Netlify / Cloudflare Pages)
- **Build command**: `npm run build`
- **Output directory**: `dist`
- **Variables de entorno requeridas**:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
  - `VITE_PUBLIC_APP_URL` (ej. `https://app.tudominio.com`)
- **SPA Fallback**: Configura redirección de todas las rutas (`/*`) a `/index.html` con estado `200` para soportar `/registro/:slug` y `/admin/*`.

## 4. Verificación Post-Despliegue
1. Inicia sesión y crea una organización y un evento de prueba.
2. Verifica que `/registro/<slug>` cargue sin marca de plataforma y permita registrar un asistente.
3. Prueba el escáner desde un dispositivo móvil con HTTPS (requerido por navegadores para acceso a cámara).
