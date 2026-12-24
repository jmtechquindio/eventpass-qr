-- seed.sql
-- Estructura de referencia inicial para EventPass QR.
-- Este archivo no inserta usuarios ni contraseñas simuladas.
-- Para promover un usuario existente (creado en Supabase Auth) a Superadmin:
--
-- UPDATE public.profiles
-- SET is_superadmin = true
-- WHERE email = 'admin@tuorganizacion.com';

SELECT 'EventPass QR schema ready. Create users via Supabase Auth.' AS status;
