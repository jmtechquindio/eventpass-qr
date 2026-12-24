# Modelo de Base de Datos — EventPass QR

## 1. Diagrama Entidad-Relación (Resumen)
- `organizations` 1──N `organization_members` N──1 `profiles`
- `organizations` 1──N `events`
- `events` 1──1 `event_branding`
- `events` 1──N `registration_fields`
- `events` 1──N `event_staff` N──1 `profiles`
- `organizations` 1──N `attendees`
- `events` 1──N `registrations` N──1 `attendees`
- `registrations` 1──N `qr_credentials`
- `registrations` 1──N `check_ins`
- `organizations` / `events` 1──N `audit_logs`
- `events` 1──N `email_notifications`

## 2. Tablas Principales

| Tabla | Propósito | Restricciones Clave |
| :--- | :--- | :--- |
| `organizations` | Empresas/instituciones clientes (tenants) | `slug` UNIQUE |
| `profiles` | Perfil extendido de `auth.users` | `id` FK -> `auth.users`, `is_superadmin` |
| `organization_members` | Membresía y rol en organización | UNIQUE(`organization_id`, `user_id`) |
| `events` | Eventos por organización | `slug` UNIQUE, `max_capacity > 0`, `status` CHECK |
| `event_staff` | Asignación de coordinadores/acceso por evento | UNIQUE(`event_id`, `user_id`) |
| `event_branding` | Identidad visual por evento | `event_id` UNIQUE |
| `registration_fields` | Campos configurables del formulario | UNIQUE(`event_id`, `field_key`) |
| `attendees` | Datos personales (separados de accesos) | UNIQUE(`organization_id`, `document_type`, `document_number`) |
| `registrations` | Vínculo asistente-evento + respuestas | `registration_code` UNIQUE, UNIQUE(`event_id`, `attendee_id`) |
| `qr_credentials` | Hash SHA-256 del token QR y estado | `token_hash` UNIQUE, `status` (`active`, `used`, `revoked`) |
| `check_ins` | Registro de intentos y accesos | Índice único parcial (`registration_id`) WHERE `result = 'green'` |
| `audit_logs` | Trazabilidad de acciones administrativas | Índices por `organization_id`, `event_id`, `created_at` |
| `email_notifications` | Cola/registro real de correos enviados | `status` (`queued`, `sent`, `failed`, `provider_not_configured`) |

## 3. Funciones Transaccionales PostgreSQL (RPC)
1. `public.register_attendee_for_event(...)`:
   - Valida que el evento exista, esté publicado/activo y con registro habilitado (o usuario autorizado en modo admin).
   - Bloquea la fila del evento (`FOR UPDATE`) para verificar `max_capacity` contra inscripciones no canceladas.
   - Verifica duplicados por documento o correo según configuración del evento.
   - Crea o actualiza el registro en `attendees`, inserta `registrations` y genera `qr_credentials` con token aleatorio CSPRNG (`gen_random_bytes(32)`), guardando solo el hash SHA-256 y devolviendo el token plano en la respuesta inmediata de la creación.
2. `public.validate_and_checkin_qr(p_event_id uuid, p_raw_token text, p_device_info text)`:
   - Verifica autenticación y rol autorizado para `p_event_id`.
   - Calcula `sha256(p_raw_token)` y bloquea la fila en `qr_credentials` (`FOR UPDATE`).
   - Retorna `green`, `yellow` o `red` con mensaje explícito y marca `qr_credentials.status = 'used'` + inserta en `check_ins`.
   - Si ya fue usado, retorna `red` con `first_checkin_at` y mensaje `"ESTE ASISTENTE YA FUE REGISTRADO"`.
3. `public.manual_checkin_registration(p_event_id uuid, p_registration_id uuid, p_device_info text)`:
   - Permite ingreso por búsqueda manual de documento/nombre con las mismas reglas de unicidad atómica.
4. `public.regenerate_qr_credential(p_registration_id uuid)`:
   - Revoca credenciales activas anteriores de la inscripción, genera una nueva y registra el evento en `audit_logs`.
