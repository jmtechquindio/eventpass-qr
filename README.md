# EventPass QR — Plataforma Multievento de Registro y Control de Acceso

Plataforma SaaS multi-tenant para gestionar inscripciones, personalización de marca (branding), acreditación digital con códigos QR criptográficamente seguros y control de acceso en tiempo real.

## Stack Tecnológico
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Motion, Lucide React, Recharts, React Hook Form + Zod.
- **PWA**: `vite-plugin-pwa` (optimizada para móviles del personal de ingreso, sin caché de respuestas de validación).
- **QR & Documentos**: `qrcode` / `qrcode.react`, `html5-qrcode`, `jspdf`, `exceljs`.
- **Backend**: Supabase (PostgreSQL, Auth, Storage, Edge Functions, RLS, RPC transaccionales).
- **Pruebas**: Vitest, React Testing Library, Playwright.

## Inicio Rápido

1. **Instalar dependencias**:
   ```bash
   npm install
   ```

2. **Configurar variables de entorno**:
   Copia `.env.example` a `.env` y completa las credenciales reales de tu proyecto Supabase:
   ```env
   VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
   VITE_SUPABASE_ANON_KEY=tu-anon-key-publica
   ```

3. **Ejecutar migraciones SQL en Supabase**:
   En el SQL Editor de Supabase (o mediante CLI), ejecuta en orden:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_policies.sql`
   - `supabase/migrations/0003_rpc_functions.sql`

4. **Ejecutar en desarrollo**:
   ```bash
   npm run dev
   ```

5. **Ejecutar pruebas**:
   ```bash
   npm run test        # Pruebas unitarias e integración (Vitest)
   npm run lint        # Verificación de tipos TypeScript
   npm run build       # Compilación de producción + PWA
   npm run test:e2e    # Pruebas E2E (Playwright)
   ```

## Documentación Adicional
- [ARCHITECTURE.md](./ARCHITECTURE.md) — Arquitectura modular y flujo de seguridad QR.
- [DATABASE.md](./DATABASE.md) — Esquema relacional, índices y funciones RPC.
- [SECURITY.md](./SECURITY.md) — Aislamiento RLS, Ley 1581 de 2012 y sanitización.
- [QA.md](./QA.md) — Matriz de pruebas obligatorias.
- [DEPLOYMENT.md](./DEPLOYMENT.md) — Guía de despliegue a producción.
