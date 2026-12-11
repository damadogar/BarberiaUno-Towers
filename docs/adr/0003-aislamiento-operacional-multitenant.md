# ADR-0003 — Aislamiento operacional multi-tenant (colas, storage, caché, límites)

- **Estado:** Aceptado
- **Fecha:** 2026-12-11
- **Autor:** baluarte (plataforma/ops) + eneida (arquitectura), orquestado por orquesta
- **Contexto de decisión:** Hardening multi-tenant — bloque MT-6 (preparación de blast-radius)

## Contexto

[ADR-0002](0002-estrategia-multi-tenant.md) aísla los **datos** (columna `tenantId` + capa de acceso
+ RLS). Falta fijar el aislamiento **operacional**: que una barbería no afecte a otra por la vía de
los trabajos en segundo plano, los archivos, la caché o el consumo de recursos. Hoy no hay ni bucket
de archivos ni Redis, pero el contrato debe quedar escrito **antes** de crecer clientes, para que
cuando se introduzcan ya nazcan con prefijo/clave por tenant (no es refactor barato después).

Este ADR fija convenciones. La **implementación mínima** de los límites vive en MT-7; aquí se
documenta el contrato y el estado actual.

## Decisión

### 1. Colas y trabajos (pg-boss)

- Todo job **de un tenant** lleva `tenantId` en su payload; el handler lo estampa en cada escritura
  (nunca infiere el tenant de otra cosa).
- Los crons que **barren varios tenants** con el cliente base (p. ej. `reminders.send`,
  `reports.scheduled`) deben: (a) leer `tenantId` de la fila origen, (b) re-evaluar features **por
  tenant**, y (c) estampar ese `tenantId` en cada fila que escriben. (Ya se cumple; revisado en MT-5.)
- **Logs del worker** con `tenantId` estructurado cuando el trabajo es de un tenant. **Estado
  actual:** los crons loguean agregados (`[worker] N recordatorios enviados`) sin label por tenant;
  el label estructurado se implementa en **MT-7.5**.
- (Futuro) colas o prioridad por tenant si un cliente satura; hoy una sola cola global (aceptado,
  "noisy neighbor" mitigado por los límites del punto 4).

### 2. Storage de archivos (contrato, aún sin bucket)

Cuando se introduzca almacenamiento de objetos (logos, imágenes del sitio, evidencias, exportes):

- **Prefijo obligatorio por tenant:** `tenants/{tenantId}/{dominio}/{archivo}`
  (p. ej. `tenants/clx.../branding/logo.png`, `tenants/clx.../reports/2026-12.pdf`).
- **URLs firmadas** de vida corta; **nunca** listar el bucket sin filtro de prefijo.
- No servir un upload por **path adivinable**: autorizar cada lectura contra la **sesión/host** del
  tenant (un objeto de `tenants/A/...` no se sirve a una sesión del tenant B aunque se adivine la URL).
- El `tenantId` del path se valida contra el tenant resuelto por host/sesión antes de firmar o servir.

### 3. Caché (contrato, aún sin Redis)

- Si se introduce Redis u otra caché compartida: **toda** clave de datos de tenant se prefija
  `tenant:{tenantId}:...` (p. ej. `tenant:clx...:catalogo`, `tenant:clx...:features`).
- **Prohibido** cachear catálogos, features o disponibilidad en una clave **global** sin tenant.
- La caché en memoria por request (React `cache`, el memo de features del worker) ya está acotada al
  tenant resuelto y no cruza procesos; no aplica el prefijo pero **tampoco** debe compartirse entre
  tenants dentro del mismo request.

### 4. Límites (noisy neighbor)

- **Rate limit** en `api/reservas/*` por `IP + tenant`. **Mínimo en memoria** se implementa en
  **MT-7.2**; se documenta que en multi-instancia el límite real necesita Redis (punto 3).
- **Timeouts** en los providers externos (mail/WhatsApp/LLM): parcialmente ya; medir `UsageCost` por
  tenant (PROYECTO §8.5) cuando entren los providers de pago.

## Consecuencias

- Cualquier feature nueva que toque archivos, caché compartida o una cola **debe** seguir el prefijo/
  clave/label de este ADR; el review lo exige.
- El contrato permite introducir S3/Redis más adelante sin re-diseñar rutas ni arriesgar fugas por
  path/clave adivinable.
- Lo que queda **implementado** aquí es el contrato (documento); los límites y el label de logs se
  materializan en MT-7. No se añade Redis ni bucket todavía.
