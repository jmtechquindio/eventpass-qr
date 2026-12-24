# Arquitectura de la Plataforma — EventPass QR

## 1. Visión General
**EventPass QR** es una plataforma SaaS multiempresa (multi-tenant) y multievento para la gestión de inscripciones, personalización de marca (branding), acreditación digital con códigos QR criptográficamente seguros y control de acceso en tiempo real.

## 2. Jerarquía Multi-Tenant
```
PLATAFORMA (Superadmin)
  └── ORGANIZACIONES (org_admin)
       ├── EVENTO A (event_coordinator, access_staff)
       │    ├── Branding propio (logo, portada, colores, textos)
       │    ├── Formulario configurable (campos estándar + personalizados)
       │    ├── Inscripciones + Credenciales QR (hash SHA-256)
       │    └── Registro de accesos (check_ins atómicos)
       └── EVENTO B
```

## 3. Stack Tecnológico
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 + Motion + Lucide React + Recharts.
- **Formularios y Validación**: React Hook Form + Zod.
- **QR**: `qrcode` / `qrcode.react` (generación) y `html5-qrcode` (escáner con cámara).
- **PDF y Exportación**: `jspdf` (acreditaciones y certificados PDF) y `exceljs` (importación/exportación XLSX/CSV).
- **PWA**: `vite-plugin-pwa` para instalación en dispositivos móviles del personal de acceso.
- **Backend y Datos**: Supabase (PostgreSQL, Auth, Storage, Edge Functions, RLS, RPC transaccionales).
- **Pruebas**: Vitest + React Testing Library + Playwright.

## 4. Estructura Modular
```text
src/
  components/       # Componentes UI reutilizables (Button, Card, Modal, Badge, etc.)
  layouts/          # Layouts (AdminLayout, PublicEventLayout, ScannerLayout)
  modules/
    organizations/  # Gestión de organizaciones (Superadmin / Org Admin)
    events/         # Creación, estado, configuración de eventos
    branding/       # Editor visual de identidad y vista previa en vivo
    registrations/  # Formularios dinámicos, registro público e interno
    attendees/      # Directorio, importación XLSX/CSV, exportación
    qr/             # Generación, visualización, descarga PNG/PDF, revocación
    check-in/       # Escáner cámara, búsqueda manual, validación atómica
    reports/        # Dashboard en tiempo real, gráficos Recharts, reportes
    certificates/   # Plantilla y emisión de certificados PDF por asistencia
    users/          # Gestión de miembros, roles y staff por evento
  hooks/            # Hooks de autenticación, permisos y estado
  services/         # Clientes de Supabase y llamadas RPC
  schemas/          # Esquemas Zod compartidos
  types/            # Tipos TypeScript del dominio
  utils/            # Utilidades (criptografía cliente, sanitización, formato)
supabase/
  migrations/       # Migraciones SQL versionadas (tablas, índices, RLS, RPC)
  functions/        # Edge Functions (registro público atómico, envío de correos, QR)
  seed.sql          # Datos iniciales de estructura (sin credenciales)
tests/
  unit/             # Pruebas unitarias Vitest
  integration/      # Pruebas de integración
  e2e/              # Pruebas end-to-end Playwright
```

## 5. Flujo Crítico de Seguridad QR y Control de Acceso
1. **Generación**: El servidor (PostgreSQL / Edge Function) genera un token aleatorio criptográficamente seguro (`32 bytes` hex/base64url). El QR contiene únicamente el token opaco (sin datos personales).
2. **Almacenamiento**: La base de datos almacena únicamente `token_hash = encode(digest(token, 'sha256'), 'hex')` en `qr_credentials`. El token en texto plano se entrega una sola vez al asistente en su acreditación.
3. **Validación Atómica (`rpc_validate_and_checkin`)**:
   - Exige usuario autenticado con rol autorizado (`superadmin`, `org_admin`, `event_coordinator`, `access_staff`) asignado a la organización o evento.
   - Bloquea la fila de `qr_credentials` con `SELECT ... FOR UPDATE` dentro de una transacción PostgreSQL.
   - Verifica estado del evento, estado de la inscripción y estado de la credencial.
   - Aplica índice único parcial en `check_ins (registration_id) WHERE result = 'green'`.
   - Si dos dispositivos escanean simultáneamente, solo el primero obtiene `green`; el segundo recibe `red` con `"ESTE ASISTENTE YA FUE REGISTRADO"` y la fecha/hora exacta del primer ingreso.
4. **Sin modo offline engañoso**: Si no hay conexión con el servidor, el escáner bloquea la validación e informa claramente que se requiere conexión.

## 6. Riesgos Identificados y Mitigaciones
- **Escaneo concurrente / doble ingreso**: Mitigado con `SELECT ... FOR UPDATE` + índice único parcial en PostgreSQL.
- **Fuga de datos entre organizaciones**: Mitigado con Row Level Security (RLS) estricto en todas las tablas y funciones `SECURITY DEFINER` con validación explícita de pertenencia.
- **Subida de SVG maliciosos (XSS)**: Mitigado validando MIME type, tamaño máximo y sanitizando SVG (eliminando `<script>`, `on*`, `foreignObject`) antes de subir a Supabase Storage.
- **Exposición de PII en códigos QR**: Mitigado usando tokens opacos aleatorios; el QR no contiene nombre, documento ni correo.
- **Falta de proveedor de correo configurado**: Si no hay API key de Resend/SMTP en Edge Functions, el sistema registra el estado `provider_not_configured` en `email_notifications` sin simular envíos exitosos.
