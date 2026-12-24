# Seguridad y Privacidad — EventPass QR

## 1. Aislamiento Multi-Tenant y Row Level Security (RLS)
- Todas las tablas del esquema `public` tienen `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`.
- El aislamiento se garantiza en PostgreSQL mediante funciones auxiliares `SECURITY DEFINER`:
  - `is_superadmin(uid)`
  - `has_org_role(uid, org_id, roles[])`
  - `has_event_role(uid, event_id, roles[])`
- Ningún usuario de una organización puede leer, insertar, actualizar o eliminar registros de otra organización.
- El rol `access_staff` solo puede consultar información mínima de validación y ejecutar RPC de check-in; no puede modificar inscripciones, crear eventos ni regenerar QR.

## 2. Seguridad de Códigos QR
- Los códigos QR contienen únicamente un token opaco aleatorio de 256 bits (`gen_random_bytes(32)`).
- No se incluye PII (nombre, cédula, correo) en el payload del QR.
- En base de datos se almacena únicamente el hash SHA-256 (`token_hash`).
- La validación es exclusivamente del lado del servidor y atómica.

## 3. Protección de Datos Personales (Normativa Colombiana — Ley 1581 de 2012)
- Todo formulario público incluye:
  - Aviso de privacidad configurable por evento.
  - Casilla obligatoria de autorización expresa para el tratamiento de datos personales (`privacy_consent_at`).
  - Finalidad explícita de la recolección (gestión de inscripción, acreditación y control de acceso al evento).
  - Separación lógica entre datos personales (`attendees`) y eventos de acceso (`check_ins`).
- Soporte para exportación y eliminación/anonimización bajo solicitud del titular por parte del administrador autorizado, con registro en `audit_logs`.

## 4. Validación de Archivos y Prevención XSS
- Logos e imágenes de portada se validan por tipo MIME (`image/png`, `image/jpeg`, `image/webp`, `image/svg+xml`) y tamaño máximo (2 MB logos, 5 MB portadas).
- Los archivos SVG se sanitizan eliminando etiquetas `<script>`, `<iframe>`, `<foreignObject>` y atributos `on*` antes de almacenarse.

## 5. Gestión de Credenciales
- Las claves privilegiadas (`SUPABASE_SERVICE_ROLE_KEY`, claves de proveedor de correo) nunca se incluyen en el bundle frontend (`VITE_*`).
- El frontend utiliza únicamente `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
