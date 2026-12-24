# Plan y Matriz de QA — EventPass QR

## 1. Estrategia de Pruebas
- **Pruebas Unitarias (Vitest + Testing Library)**: Esquemas Zod, sanitización SVG, utilidades de formato, componentes de formulario dinámico, lógica de importación CSV/XLSX.
- **Pruebas de Integración**: Flujos de validación de formularios, generación de PDF/QR, políticas RLS y RPC en Supabase.
- **Pruebas End-to-End (Playwright)**: Recorrido completo de aceptación (Creación -> Branding -> Registro público -> QR -> Escáner -> Duplicado -> Dashboard -> Exportación -> Aislamiento).

## 2. Matriz de Casos Obligatorios

### A. Inscripción
- [ ] Inscripción pública válida genera confirmación y QR.
- [ ] Campos obligatorios vacíos bloquean envío con mensajes claros.
- [ ] Correo con formato inválido es rechazado.
- [ ] Documento duplicado es rechazado cuando `allow_duplicate_document = false`.
- [ ] Capacidad agotada impide nuevas inscripciones confirmadas.

### B. Códigos QR
- [ ] Generación de token único y almacenamiento solo por hash.
- [ ] QR válido retorna estado VERDE en primer escaneo.
- [ ] QR alterado o inexistente retorna estado ROJO.
- [ ] QR de inscripción cancelada retorna estado ROJO.
- [ ] QR revocado/regenerado invalida el anterior y habilita el nuevo.

### C. Control de Acceso
- [ ] Primer escaneo registra fecha, hora y usuario que escaneó.
- [ ] Segundo escaneo muestra ROJO: `"ESTE ASISTENTE YA FUE REGISTRADO"` con fecha/hora original.
- [ ] Dos escaneos simultáneos solo aprueban uno (atomicidad DB).
- [ ] Cámara sin permisos muestra mensaje claro y fallback a búsqueda manual.
- [ ] Sin conexión a internet bloquea validación y no simula acceso verde.
- [ ] Búsqueda manual por documento o nombre permite validar e ingresar.

### D. Multiempresa y Permisos
- [ ] Organización A no puede ver eventos ni asistentes de Organización B.
- [ ] `access_staff` no puede editar asistentes ni generar QR.
- [ ] Acceso no autenticado a rutas administrativas redirige a login.

### E. Interfaz y Dispositivos
- [ ] Responsive en escritorio (1440px), tableta (768px) y móvil (390px).
- [ ] Consola sin errores ni warnings críticos.
