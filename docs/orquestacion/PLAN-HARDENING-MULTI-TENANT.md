# Plan de hardening multi-tenant + white-label

> **Objetivo:** dejar la base **blindada** para onboarding de varios clientes del mismo rubro
> (dominios/subdominios, marca y contenido por tenant) **antes** de seguir construyendo el
> sitio público / más módulos de producto.
>
> **Origen:** auditoría de arquitectura (2026-12-10). Alineado a ADR-0002, §5, §6.8 y §8.5 de
> `docs/PROYECTO.md`.
>
> **Cobertura:** este plan es la **matriz completa** de hallazgos (críticos y no críticos) de
> esa auditoría + blindajes preventivos que el audit señaló como deuda/aceptables. Ver
> §“Matriz auditoría → plan”. Nada del audit queda “solo mencionado”: o se implementa, o se
> decide por escrito (ADR/nota) con fecha.
>
> **Modo de trabajo:** Claude Code ejecuta por bloques (MT-0 → MT-7). Cada bloque cierra con
> verificación (`pnpm typecheck && pnpm test && pnpm lint`) y, si tocó datos, `pnpm --filter
> @barberia/db test:int`. Actualizar `docs/orquestacion/ESTADO.md` al cerrar cada bloque.
> Commits en español (Conventional Commits). **No adelantar bloques sin visto bueno de DAG.**

---

## Matriz auditoría → plan (trazabilidad)

| # | Hallazgo / sugerencia de la auditoría | Severidad | ¿Estaba en el plan v1? | Bloque |
| - | ------------------------------------- | --------- | ---------------------- | ------ |
| 1 | Resolución por dominio/subdominio OK; fail 404 sin tenant | OK / mantener | Parcial | MT-1 (no regresionar) |
| 2 | `?tenant=` / body slug solo en dev | OK / mantener | Implícito | MT-1 + test anti-regresión |
| 3 | Fallback hardcode `"barberia-demo"` en home | Baja–Media | **No** | MT-1 / MT-3 |
| 4 | Tenant suspendido sigue sirviendo web/API pública | **Alta** | Sí | MT-1 |
| 5 | Sin flag `Tenant.activo` | **Alta** | Sí | MT-1 |
| 6 | API pública no chequea features de reserva | Media | **Débil** | MT-1 |
| 7 | Estrategia shared DB + `tenantId` + app layer + RLS | OK | Contexto | — |
| 8 | Cliente base bypasea RLS (disciplina humana) | **Alta** (residual) | Sí | MT-5 |
| 9 | Crons worker con base cross-tenant | OK si disciplina | Parcial | MT-5 review checklist |
| 10 | IDOR por id cruzado (customer/barber/service) | Mitigado por scoping; falta test API | **Débil** | MT-5 |
| 11 | Unicidad `celular` por tenant | OK | — | Mantener |
| 12 | Email staff `@unique` global (no multi-membership) | Media (producto) | Sí (solo decisión) | MT-6 |
| 13 | Sesión lleva `tenantId`; panel usa sesión no body | OK | — | Mantener + MT-4 |
| 14 | Sesión **no** amarrada al host del tenant | Media | Sí | MT-4 |
| 15 | Better Auth `trustedOrigins` / multi-host cookies | Media | **Débil** | MT-4 |
| 16 | Hardcodes demo (`svc_demo_*`, textos, WA fijo) | **Alta** (blocker white-label) | Sí | MT-2 / MT-3 |
| 17 | CSS/tokens de marca globales (sitio) | **Alta** | Sí | MT-3 |
| 18 | Panel `staff.css` marca única (nombre sí por tenant) | Baja | Diferido | MT-7 (opcional logo panel) |
| 19 | §6.8 config desde panel incompleta | **Alta** | Sí | MT-2 |
| 20 | Sin Redis/S3 → diseñar prefijos por tenant | Baja (preventivo) | Sí diseño | MT-6 + MT-7 contrato |
| 21 | pg-boss colas globales (noisy neighbor) | Media ops | Diseño | MT-6 / MT-7 |
| 22 | Deploy compartido = blast radius de código | Aceptado + mitigar | Diseño | MT-7 |
| 23 | Rate limit por tenant ausente | Media | Solo futuro | **MT-7 implementar mínimo** |
| 24 | Observabilidad sin label `tenantId` | Baja–Media | **No** | MT-7 |
| 25 | Host header / `X-Forwarded-Host` / `www` / slugs reservados | Media | **No** | MT-7 |
| 26 | Pooling + `SET LOCAL ROLE` (ADR-0002 cuidado) | Media (prod) | **No** | MT-7 |
| 27 | Toda tabla nueva debe llevar RLS | Media (proceso) | **Débil** | MT-5 checklist |
| 28 | Secrets WhatsApp/SMTP por tenant vs globales | Media (pre-Etapa 3) | **No** | MT-7 |
| 29 | Seed / CI con **segundo tenant** permanente | Media | Solo aceptación MT-3 | MT-3 + MT-5 |
| 30 | Monorepo ≠ fuga de datos (respuesta al mentor) | Educativo | Anexo B | — |
| 31 | Composite FK `(tenantId, id)` | Baja | Opcional | MT-5 opcional / aplazable |
| 32 | Runbook alta cliente | Media | Sí | MT-6 |
| 33 | Canary/rollback / feature flag de deploy | Baja–Media | **No** | MT-7 |
| 34 | Auditoría de intentos denegados (cross-tenant) | Baja | **No** | MT-7 |
| 35 | Habeas data: export/borrado por tenant (Ley 1581) | Media (cumplimiento) | **No** | MT-7 (diseño + stub) |

**Respuesta directa:** la v1 del plan cubría bien lo **P0 de datos/white-label**, pero **no** estaba al 100 %. Esta revisión cierra los huecos (#3, #6, #10, #15, #23–#29, #33–#35) con **MT-7** y endurece el DoD: para “blindado desde un principio”, **MT-1…MT-5 + MT-7 mínimos** son obligatorios antes de seguir el sitio.

---

## 0. Contexto y decisión (no negociable)

### Qué NO vamos a hacer

- No partir el monorepo “por cliente”.
- No crear DB/schema por tenant (seguimos columna `tenantId` + capa app + RLS).
- No meter `if (tenant === "clienteX")` en el código.

### Qué SÍ vamos a hacer

- Mitigar blast radius lógico (gates de tenant, sesión↔host, enforcement de scoping).
- Sacar hardcodes de marca/contenido de la demo hacia datos por tenant.
- Dejar un camino claro para onboarding del **cliente 2** sin tocar código de plantilla.

### Orden de ejecución (prioridad)

| Bloque | Nombre | Prioridad | ¿Obligatorio antes de seguir el sitio? |
| ------ | ------ | --------- | -------------------------------------- |
| MT-0   | Inventario + reglas de juego | P0 | Sí (gate de diseño) |
| MT-1   | Tenant servible + anti-regresión resolución | P0 | **Sí** |
| MT-2   | White-label: marca + contenido en BD | P0 | **Sí** |
| MT-3   | Sitio público 100 % data-driven + seed tenant B | P0 | **Sí** |
| MT-4   | Auth: sesión ↔ host + Better Auth multi-host | P0* | **Sí** (elevado: blindaje) |
| MT-5   | Enforcement anti-fuga + tests IDOR/API + checklist RLS | P0* | **Sí** (elevado: blindaje) |
| MT-6   | Runbook alta tenant + decisiones email/storage | P1 | **Sí** (doc/decisiones; impl. S3/Redis diferible) |
| MT-7   | Blindajes preventivos (host, rate limit, pool, secrets, obs.) | P1 | **Sí** (mínimos listados abajo) |

\*Antes eran P1 “recomendado”; para el objetivo de DAG (“blindado desde un principio”) pasan a obligatorios.

**Regla:** no retomar “belleza” del sitio ni nuevas features de producto hasta cerrar **MT-0…MT-7 (mínimos)**.

---

## MT-0 — Inventario y contrato congelado

### Qué hacer

1. Congelar el contrato de “tenant público resoluble” (qué campos mínimos debe tener un tenant para servir web).
2. Listar todos los hardcodes actuales del sitio público y del panel que asumen la demo.
3. Definir el shape de `Tenant.configuracion` (JSON tipado en `packages/core` o `packages/db`) vs. columnas dedicadas.

### Archivos a revisar (evidencia actual)

- `apps/web/src/app/(public)/page.tsx` — maps `SERVICE_IMG`, `BARBER_IMG`, textos, WhatsApp fijo.
- `apps/web/src/app/(public)/sitio.css` — tokens de marca globales.
- `apps/web/src/app/staff.css` — tokens del panel (puede seguir global; marca pública es prioritaria).
- `packages/db/prisma/schema.prisma` — `Tenant`, `Subscription`, `User.email @unique`.
- `packages/db/src/tenant.ts` — resolución + scoping.
- `apps/web/src/lib/tenant.ts` — resolución por request.
- `apps/web/src/lib/session.ts` / `packages/auth` — sesión.

### Entregable

- Tabla en este mismo doc (sección “Anexo A”) actualizada con el inventario final.
- Tipos TypeScript del contrato `TenantPublicProfile` / `TenantBranding` (propuestos en MT-2).

### Criterio de cierre

- [ ] Inventario de hardcodes completo (ruta + línea / símbolo).
- [ ] Decisión documentada: qué va en columnas vs. `configuracion` JSON.
- [ ] DAG aprueba el shape antes de migrar.

### Decisión recomendada (propuesta para aprobar)

| Dato | Dónde | Motivo |
| ---- | ----- | ------ |
| `nombre`, `slug`, `dominio`, `zonaHoraria`, `whatsappPhoneId`, `googleReviewUrl` | Columnas `Tenant` (ya existen) | Lookup / unicidad / índices |
| `activo` (bool) | **Nueva columna** `Tenant.activo` | Gate barato y claro |
| Logo, colores, tipografías, hero, textos SEO, dirección, teléfono visible, WhatsApp E.164 de contacto, imágenes de banda | `Tenant.configuracion.branding` + `Tenant.configuracion.site` (JSON tipado) | Flexible sin migración por cada campo de copy |
| Foto / rol de barbero | Columnas o campos en `Barber` (ya hay `foto`) | No maps por id de seed |
| Imagen / descripción corta de servicio | Campos en `Service` (añadir si faltan) | Catálogo real, no `svc_demo_*` |

---

## MT-1 — Tenant servible (fail-safe de negocio)

### Problema

Hoy un tenant con suscripción `SUSPENDIDA` (o futuro inactivo) **sigue resolviendo por host** y la API pública de reservas **no** chequea features/suscripción. El panel sí apaga módulos vía `resolveFeatures`.

### Qué hacer

1. Añadir `Tenant.activo Boolean @default(true)` (+ migración + RLS ya cubre `Tenant` por `id`).
2. Crear helper puro o de capa datos, p. ej. `assertTenantServable(tenant, subscription)` / `isTenantServable(...)`:
   - `activo === true`
   - suscripción **no** `SUSPENDIDA` (si no hay fila de suscripción: definir política — recomendado: **no servible en prod**, o servible solo en seed/dev).
3. Usarlo en:
   - `resolveRequestTenant` (o justo después, en un wrapper `resolveServableRequestTenant`)
   - Todas las rutas `apps/web/src/app/api/reservas/*`
   - Home pública `(public)/page.tsx`
4. **Además del estado de suscripción:** si existe feature de agenda/reservas públicas en el catálogo de features, exigirla encendida para `catalogo` / `disponibilidad` / `apartar` / `confirmar` (no basta con “tenant existe”).
5. Respuestas seguras:
   - Web: `notFound()` o página mínima “barbería no disponible” (sin datos de negocio).
   - API: `404` o `503` con mensaje genérico en español (sin filtrar existencia sensible de más).
6. **Anti-regresión de resolución:**
   - En producción, ignorar siempre `?tenant=` / `body.tenant` (test que falle si alguien lo reabre).
   - Quitar el literal hardcode `"barberia-demo"` de la home: usar env `DEV_TENANT_SLUG` (o similar) solo fuera de production.
7. Tests:
   - Unit: matriz `activo` × estado suscripción × feature reservas.
   - Int o smoke: tenant suspendido no entrega catálogo / no aparta hora.
   - Test: en `NODE_ENV=production` el slug de query no cambia el tenant.

### Archivos clave

- `packages/db/prisma/schema.prisma`
- Nueva migración
- `packages/db/src/tenant.ts` o `packages/db/src/tenant-status.ts`
- `packages/core/src/features/resolve.ts` (coherencia con SUSPENDIDA)
- `apps/web/src/lib/tenant.ts`
- `apps/web/src/app/api/reservas/**`
- Seed: demo `activo: true` + suscripción ACTIVA

### Criterio de cierre

- [ ] Tenant inactivo, sin suscripción válida o `SUSPENDIDA` → no reserva pública ni catálogo.
- [ ] Feature de reservas apagada → API pública rechaza.
- [ ] Cero literal `"barberia-demo"` en código de app (solo env/seed).
- [ ] Test anti-regresión: `?tenant=` inerte en production.
- [ ] Panel: ADMIN del tenant suspendido ve mensaje claro (features vacías ya; opcional banner).
- [ ] Tests verdes + `test:int` si aplica.
- [ ] Commit: `fix(tenant): bloquear tenants inactivos o suspendidos en web pública`

---

## MT-2 — White-label: marca y contenido por tenant (datos)

### Problema

Hardcodes de demo en código (`svc_demo_*`, textos, WhatsApp fijo, CSS único). Eso obliga a tocar código por cliente → no escala.

### Qué hacer

#### 2.1 Modelo tipado (sin `if` por cliente)

En `packages/core` (puro) definir algo como:

```ts
// Pseudocontrato — ajustar nombres al estilo del repo
export interface TenantBranding {
  logoUrl: string | null;
  primaryColor: string;   // CSS color
  accentColor: string;
  inkColor: string;
  backgroundColor: string;
  fontDisplay: string;    // nombre de familia o token
  fontBody: string;
}

export interface TenantSiteContent {
  tagline: string;
  heroTitle: string;
  heroSubtitle: string;
  ctaLabel: string;
  aboutHtmlOrText: string;
  addressLine: string | null;
  cityLabel: string | null; // opcional; demo quitó ciudad visible
  phoneE164: string;        // WhatsApp / click-to-chat
  seoTitle: string;
  seoDescription: string;
  ogImageUrl: string | null;
  heroImages: string[];     // paths o URLs
  bandImages: string[];
}

export interface TenantPublicConfig {
  branding: TenantBranding;
  site: TenantSiteContent;
}
```

Validación con Zod (si el repo ya lo usa) o guards puros + tests.

#### 2.2 Persistencia

- Guardar bajo `Tenant.configuracion` claves `branding` + `site` (merge seguro con defaults).
- Helpers en `packages/db`:
  - `getTenantPublicConfig(base, tenantId)`
  - `updateTenantBranding(...)` / `updateTenantSiteContent(...)` (ADMIN, scoped `withTenant` o update de Tenant con cuidado: `Tenant` es especial en RLS).
- Ampliar seed demo para poblar branding/site **desde datos**, no desde maps en React.
- Campos faltantes en catálogo:
  - `Service`: `descripcion`?, `imagenUrl`?
  - `Barber`: ya tiene `foto`; añadir `especialidad` o `rolPublico` si no existe.

#### 2.3 Panel §6.8 (mínimo viable)

UI ADMIN en `/panel/configuracion` (o similar):

- Nombre, dominio, slug (slug con cuidado; puede ser solo lectura post-alta).
- Logo URL, colores (inputs), textos del sitio, teléfono WhatsApp, dirección, Google Review URL.
- Preview simple (opcional en este bloque).

No hace falta el CMS completo de §6.8 de un golpe: **MVP = lo que el sitio público necesita para dejar de hardcodear**.

### Criterio de cierre

- [ ] Tipos + parsers + tests unitarios.
- [ ] Seed escribe branding/site de la demo.
- [ ] Panel permite editar y persistir (ADMIN).
- [ ] Cero maps `svc_demo_*` / `barb_demo_*` restantes en app (se eliminan en MT-3 si aún quedan).
- [ ] Commit(s): `feat(tenant): config de marca y contenido por barbería`

---

## MT-3 — Sitio público 100 % data-driven

### Problema

`(public)/page.tsx` y CSS asumen una sola marca.

### Qué hacer

1. Home pública lee `getTenantPublicConfig` + catálogo real (`getBookingCatalog`) y renderiza textos/imágenes desde BD.
2. Inyectar CSS variables por request (p. ej. `<style>` o wrapper con `style={{ ['--brand-primary' as string]: ... }}`) alimentadas por `branding` — **una sola plantilla**.
3. Sustituir WhatsApp fijo `573000000000` por `site.phoneE164`.
4. JSON-LD / metadata (`generateMetadata`) desde `seoTitle` / `seoDescription` / `ogImageUrl` + `nombre` del tenant.
5. Imágenes de servicio/barbero: `Service.imagenUrl` / `Barber.foto` (+ fallback genérico **único**, no por id de demo).
6. Quitar comentarios del estilo “cambiar estos textos para otro vertical” que invitan a editar código; el camino oficial es panel/BD.
7. Verificar que en **producción** no exista bypass `?tenant=` (ya está; no regresionar).

### Criterio de cierre

- [ ] Se puede clonar la demo en seed como “tenant B” con otra marca y ver sitio distinto solo cambiando BD.
- [ ] No quedan IDs `*_demo_*` en el frontend.
- [ ] `notFound` si tenant no servible (MT-1).
- [ ] Smoke visual en navegador (dos tenants o al menos config cambiada).
- [ ] Commit: `refactor(web): sitio público alimentado por config del tenant`

### Prueba de aceptación “cliente 2”

**Seed permanente** (no solo temporal) `barberia-cliente-2` (o `iso-b` de tests):

- slug/dominio distintos (`cliente2.localhost` en dev)
- colores/textos/logo distintos
- servicios/barberos propios con sus imágenes
- 1 ADMIN de prueba

Resolver por host (o `DEV_TENANT_SLUG` en dev) y confirmar aislamiento + look distinto.
Ideal: script `pnpm --filter @barberia/web smoke:tenants` o test de integración que pega catálogo de A y B y compara `tenantId`/nombres.

---

## MT-4 — Auth: sesión ↔ tenant ↔ host

### Problema

El panel usa `session.tenantId` (bien para datos) pero **no valida** que el host actual sea el de ese tenant. Riesgo de confusión de marca / cookies entre subdominios. Better Auth hoy asume un `BETTER_AUTH_URL` único.

### Qué hacer

1. Documentar estrategia de dominios (PROYECTO ya la esboza):
   - Panel de plataforma: `app.tudominio.com` (SUPERADMIN).
   - Panel de barbería: ¿mismo host del sitio público o `app.` + path? **Decidir y congelar.**
2. Recomendación práctica para ahora:
   - Opción A (simple): login/panel solo en el **dominio/subdominio del tenant**; cookie host-only.
   - Opción B: panel central + selector de tenant solo para SUPERADMIN.
3. Tras `getPanelSession()`:
   - Si `role !== SUPERADMIN` y hay host resoluble: exigir `session.tenantId === resolvedTenant.id`.
   - Si no coincide → sign-out + redirect login con error.
4. Login: rechazar si el usuario no pertenece al tenant del host (salvo SUPERADMIN en host de plataforma).
5. **Better Auth multi-host (obligatorio en este bloque):**
   - `trustedOrigins` dinámico o lista desde env (`BETTER_AUTH_TRUSTED_ORIGINS`).
   - Cookies: sin `Domain=.tudominio.com` compartido entre tenants salvo decisión explícita documentada.
   - Documentar en `.env.example` el modelo elegido.
6. Tests de guards (puro) + smoke de dos hosts en dev (`demo.localhost` vs `cliente2.localhost`).

### Criterio de cierre

- [ ] Staff de tenant A no opera el panel en host de B (redirect/logout).
- [ ] SUPERADMIN solo en host de plataforma (regla documentada + test).
- [ ] `.env.example` documenta origins/cookies.
- [ ] Commit: `fix(auth): amarrar sesión del personal al tenant del host`

---

## MT-5 — Enforcement anti-fuga (disciplina → herramienta)

### Problema

El cliente Prisma **base omite RLS**. Un endpoint nuevo que olvide `withTenant` es el mayor riesgo residual.

### Qué hacer

1. **Regla de arquitectura escrita** en `CLAUDE.md` (ya parcial) + ADR corto o apéndice a ADR-0002:
   - Datos de tenant → solo vía funciones de `packages/db` que reciban `tenantId` y usen `withTenant`/`createTenantClient`.
   - `apps/web` y `apps/worker` no hacen `prisma.customer.findMany` directo.
2. **ESLint custom o script CI** (elige el más barato que sea fiable):
   - Banear en `apps/**` acceso a modelos scoped: `prisma.(customer|appointment|barber|service|...)`.
   - Permitir solo `prisma.tenant.findUnique` / resolución/plataforma con allowlist explícita.
3. Ampliar tests de aislamiento:
   - Mantener `tenant.int.test.ts`.
   - **API IDOR:** con tenant A resuelto por host, pedir `disponibilidad`/`apartar` con `barberId`/`serviceId` de B → 404/400/vacío, **nunca** datos de B.
   - Panel: `getCustomerDetail` / ficha con id de otro tenant → vacío/error.
   - Segundo tenant del seed usado en CI (`test:int` o smoke).
4. Revisar worker (checklist obligatorio en el PR):
   - Crons con cliente base: OK si siempre leen/escriben con `tenantId` de la fila origen.
   - Todo `base.*.create` stampia `tenantId` correcto.
   - Features/plan se re-evalúan por tenant (como ya hacen reminders/reports).
5. **Checklist de migración (proceso, no opcional):**
   - Toda tabla nueva con datos de negocio: columna `tenantId`, índice, FK, `ENABLE/FORCE ROW LEVEL SECURITY`, policy `tenant_isolation`, `GRANT` a `barberia_app`.
   - Si es unscoped (auth/plataforma): registrar en `TENANT_UNSCOPED_MODELS` + justificación en el PR.
   - Plantilla en `docs/` o comentario en `CLAUDE.md` (“Definition of Done de migración”).
6. Composite FKs `(tenantId, id)`: **aplazable**; no bloquea. Anotar en deuda si no se hace.

### Criterio de cierre

- [ ] Lint/script falla en CI si hay query tenant-scoped sin scoping en apps.
- [ ] Tests IDOR API + panel verdes.
- [ ] Checklist RLS de migraciones documentada y referida desde `CLAUDE.md`.
- [ ] Review de crons firmada en ESTADO (nota de bitácora).
- [ ] Commit: `chore(security): enforcement de acceso multi-tenant en apps`

---

## MT-6 — Blast radius, storage y ops (preparación)

No bloquea el sitio, pero debe quedar **diseñado** antes de crecer clientes.

### 6.1 Colas y jobs

- [ ] Convención: payload de jobs incluye siempre `tenantId` cuando el trabajo es de un tenant.
- [ ] Logs del worker con `tenantId` estructurado.
- [ ] (Futuro) colas o prioridad por tenant si un cliente satura.

### 6.2 Storage de archivos (cuando exista)

- [ ] Prefijo obligatorio: `tenants/{tenantId}/...`
- [ ] URLs firmadas; nunca listar bucket sin filtro.
- [ ] No servir uploads de otro tenant por path adivinable (autorizar contra sesión/host).

### 6.3 Caché

- [ ] Si se introduce Redis: claves `tenant:{id}:...`
- [ ] Prohibir caché global de catálogos sin clave de tenant.

### 6.4 Límites (noisy neighbor)

- [ ] Rate limit por tenant (o por IP+tenant) en `api/reservas/*`.
- [ ] Timeouts en providers (mail/WhatsApp/LLM) ya parcialmente; medir `UsageCost` por tenant (PROYECTO §8.5).

### 6.5 Email staff multi-barbería (decidir)

Hoy `User.email @unique` global → un humano no puede ser ADMIN de dos tenants con el mismo correo.

- [ ] Decisión de producto:
  - **A)** Mantener unique global (simple; alta con otro email).
  - **B)** Memberships N:N (`User` global + `StaffMembership`) — más trabajo; solo si DAG lo exige.
- [ ] Documentar la decisión en ADR breve.

### 6.6 Onboarding runbook

Checklist operativo “alta cliente nuevo” (sin código):

1. Crear `Tenant` (slug, dominio, plan, zona, activo).
2. Crear `Subscription` ACTIVA.
3. Cargar branding/site.
4. Seed servicios/barberos/horarios.
5. Crear usuarios staff (Better Auth).
6. DNS → Caddy (cuando exista Etapa despliegue).
7. Verificar: web marca correcta + panel aislado + API 404 en otro host.

### Criterio de cierre MT-6

- [ ] Runbook en `docs/runbooks/alta-tenant.md` (o sección final de este plan promovida a runbook).
- [ ] Decisiones A/B de email y storage anotadas (ADR corto o nota en `docs/adr/`).
- [ ] Contrato de paths S3/Redis escrito aunque aún no haya bucket/Redis.
- [ ] No requiere implementación completa de Redis/S3 ahora.

---

## MT-7 — Blindajes preventivos (lo que faltaba para “al máximo”)

> Cierra los ítems de la matriz que la v1 del plan dejó fuera o solo “para después”.
> Separar **mínimos obligatorios** vs **diferibles con decisión escrita**.

### 7.1 Host, proxy y colisiones de resolución — **OBLIGATORIO**

1. Confiar en `X-Forwarded-Host` / `X-Forwarded-Proto` **solo** detrás de Caddy/proxy conocido (documentar; no confiar en prod sin proxy).
2. Normalizar host: lowercase, quitar puerto, tratar `www.` (redirect o lookup alias).
3. **Slugs reservados** que no pueden ser tenant: `www`, `app`, `api`, `status`, `admin`, `static`, `assets`, etc. Validar en alta de tenant.
4. Tests unitarios de `resolveTenantByHost` con esos casos.

### 7.2 Rate limiting mínimo en API pública — **OBLIGATORIO**

1. Límite por IP (+ opcional por `tenantId`) en `api/reservas/*` (verificación y apartar son abusables).
2. Implementación simple en memoria OK para un nodo; documentar que en multi-instancia hará falta Redis (enlace a MT-6).
3. Respuesta `429` en español, sin filtrar datos.

### 7.3 Pooling y RLS (ADR-0002) — **OBLIGATORIO (doc + assert)**

1. Documentar: `SET LOCAL ROLE` / GUC exige transacción en la **misma conexión**; no usar transaction pooler que rompa `SET LOCAL` (PgBouncer en mode session o direct-to-Postgres para app).
2. Nota en `CLAUDE.md` + `.env.example` / runbook de deploy.
3. Test int existente de RLS debe seguir siendo la red de seguridad.

### 7.4 Secrets e integraciones por tenant — **OBLIGATORIO (diseño + stub)**

Antes de Etapa WhatsApp multi-cliente:

1. Decidir: token Meta a nivel **app** vs credenciales por tenant; `whatsappPhoneId` ya es por tenant.
2. No guardar secretos en `configuracion` JSON en claro sin envelope; preferir env/secret manager + referencia por tenant.
3. SMTP: ¿un correo de plataforma o por dominio del tenant? Documentar.
4. Escribir ADR corto `docs/adr/000X-secrets-por-tenant.md` (Propuesto → Aceptado).

### 7.5 Observabilidad — **OBLIGATORIO (mínimo)**

1. Todo log relevante de request/job incluye `tenantId` (o `tenantSlug`) cuando exista.
2. Contadores simples (aunque sea `console` estructurado JSON) para: reservas OK/fail, 429, tenant no servible.
3. (Diferible) métricas Prometheus/OTel — no bloquea si hay log estructurado.

### 7.6 Blast radius de deploy — **OBLIGATORIO (proceso)**

1. Checklist pre-deploy: typecheck/test/lint + `test:int` si hubo migraciones.
2. Feature flags ya existen: usarlo para apagar módulo riesgoso sin rollback de binario cuando se pueda.
3. Nota de rollback en runbook (revertir imagen / `git revert` + redeploy). Canary real = diferible hasta Etapa despliegue.

### 7.7 Auditoría de denegaciones — **RECOMENDADO → hacer mínimo**

1. Cuando scoping/API rechace acceso cruzado o tenant no servible en mutaciones sensibles, escribir `AuditLog` (si el modelo ya existe) con `tenantId` del actor o null + metadata.
2. No loguear PII de más (celular completo: enmascarar).

### 7.8 Habeas data (Ley 1581) — **DISEÑO OBLIGATORIO; impl. puede ser stub**

1. Documentar casos: exportar datos de un cliente; borrar/anonymizar por solicitud; borrado de tenant completo.
2. Stub: endpoints o scripts internos SUPERADMIN `exportTenantPii` / `purgeTenant` detrás de flag, aunque la UI llegue después.
3. No bloquea el sitio público si el diseño + issue/ADR están cerrados; sí bloquea “cumplimiento listo” de marketing.

### 7.9 Panel: logo del tenant — **OPCIONAL**

1. Sidebar del panel puede mostrar `branding.logoUrl` + nombre (ya hay nombre).
2. `staff.css` puede seguir con tema oscuro global; no es blocker white-label del sitio público.

### Criterio de cierre MT-7

- [ ] 7.1 tests de host/www/reservados verdes.
- [ ] 7.2 rate limit activo en rutas de reserva + test de 429.
- [ ] 7.3 nota pooling/RLS en docs de ops/`CLAUDE.md`.
- [ ] 7.4 ADR de secrets aceptado o propuesto con decisión de DAG.
- [ ] 7.5 logs con `tenantId` en request API reservas + worker jobs.
- [ ] 7.6 checklist deploy/rollback en runbook.
- [ ] 7.7 al menos un camino escribe AuditLog en denegación (o ticket explícito si se aplaza con OK de DAG).
- [ ] 7.8 ADR/sección habeas data + stub o backlog fechado.
- [ ] Commit(s): `fix(security): hardening de host, rate limit y ops multi-tenant`

---

## Orden sugerido de PRs / commits (Claude Code)

1. `fix(tenant): gate de tenant servible (activo + suscripción + features)`
2. `test(tenant): anti-regresión ?tenant= en production + DEV_TENANT_SLUG`
3. `feat(core): tipos de branding y contenido público por tenant`
4. `feat(db): persistencia y seed white-label + campos catálogo + tenant B`
5. `feat(web): panel mínimo de configuración §6.8`
6. `refactor(web): sitio público data-driven (sin hardcodes demo)`
7. `fix(auth): amarre sesión–host–tenant + trustedOrigins`
8. `chore(security): lint/CI anti queries sin tenant scope + checklist RLS`
9. `test(security): IDOR API/panel entre tenants`
10. `docs: runbook alta de tenant + ADRs secrets/email/storage`
11. `fix(security): host normalizado, rate limit, logs tenantId`

Cada PR: typecheck + test + lint; `test:int` si toca Prisma/RLS.

---

## Definition of Done global (antes de seguir el sitio)

Listo para retomar construcción del sitio / SEO / WhatsApp cuando:

- [ ] Matriz de arriba: todos los ítems **Alta** y **Media** en estado Hecho o “Decisión escrita”.
- [ ] MT-0…MT-5 cerrados (no “parcial”).
- [ ] MT-6: runbook + decisiones email/storage/S3-prefix.
- [ ] MT-7 mínimos: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6 (7.7–7.9 según OK de DAG).
- [ ] Existen **dos tenants** en seed/dev y se ve marca distinta + datos aislados.
- [ ] `pnpm typecheck && pnpm test && pnpm lint` verde; `test:int` verde tras cambios de datos.
- [ ] Nota en `docs/orquestacion/ESTADO.md` cerrando el “hardening multi-tenant / blindaje”.

---

## Prompt listo para Claude Code

Copiar/pegar al iniciar la sesión:

```text
Lee docs/orquestacion/PLAN-HARDENING-MULTI-TENANT.md (matriz + MT-0…MT-7) y docs/adr/0002-estrategia-multi-tenant.md.
Objetivo: blindaje multi-tenant + white-label ANTES de seguir el sitio.
Ejecuta SOLO el bloque MT-0 primero: inventario + shape TenantPublicConfig + confirmar matriz.
Muestra plan corto y espera mi visto bueno antes de migraciones o código.
No uses if (tenant === 'clienteX'). Todo por datos. DoD = matriz en Hecho o Decisión escrita.
Commits en español (Conventional Commits). Al cerrar el bloque, actualiza ESTADO.md.
```

Luego, bloque a bloque: `Ejecuta MT-1 según el plan…`, etc.

---

## Revisión 2026-12-10 — Decisiones de DAG + reconciliación SUPERADMIN

> Esta sección se añade **después** de que ya existe el panel SUPERADMIN de plataforma
> (commit `4a2375b`, `packages/db/src/platform.ts` + `/panel/barberias`). El plan v1 asumía que
> la configuración por tenant viviría solo en el panel ADMIN; hoy hay un panel de plataforma que
> cambia dónde caen varias piezas. Prevalece esta sección donde haya conflicto con el cuerpo previo.

### D-1 · Decisiones tomadas por DAG

| # | Pregunta | Decisión | Impacto |
| - | -------- | -------- | ------- |
| 1 | ¿Dónde se edita marca/contenido del sitio? | **Ambos**: SUPERADMIN (ficha del tenant) **y** ADMIN (`/panel/configuracion`) | MT-2 entrega la UI en los dos lugares, sobre los mismos helpers de `packages/db`. SUPERADMIN edita cualquier tenant; ADMIN solo el suyo (vía sesión). |
| 2 | ¿Alta del ADMIN inicial del tenant? | **Sí, es entregable** | Nuevo bloque **MT-SA.2**. Flujo de invitación / contraseña temporal; **Claude nunca teclea contraseñas**. |
| 3 | Política de servible / suscripción | **Servible en producción; los módulos se deshabilitan según la suscripción** | Ver **D-3** (reinterpreta MT-1): `activo` es el único corte duro; la suscripción controla *features*, no la visibilidad del sitio. |

### D-2 · Reconciliación con el panel SUPERADMIN (lo que ya existe y hay que ajustar)

El panel SUPERADMIN ya hace alta/edición de tenant, plan, estado de suscripción y overrides de
módulos. Sobre esa base, el hardening debe:

- **MT-1 → `createTenant` (en `platform.ts`)**: hoy **no** setea `activo` (no existe aún) ni valida
  **slugs reservados** (hueco que introdujo el panel; ver MT-7.1). Al añadir `Tenant.activo`, el alta
  debe fijarlo (`true` por defecto, editable) y rechazar slugs reservados.
- **MT-2 → UI de marca/contenido**: se monta en la **ficha del tenant del SUPERADMIN**
  (`/panel/barberias/[tenantId]`) **y** en el panel **ADMIN** (`/panel/configuracion`), ambas sobre
  `getTenantPublicConfig` / `updateTenantBranding` / `updateTenantSiteContent`. El guard decide el
  alcance: SUPERADMIN cualquier `tenantId`; ADMIN fija `tenantId = session.tenantId`.
- **MT-4 → host de plataforma**: ahora es concreto. El SUPERADMIN (`tenantId = null`) opera el panel
  de plataforma; su amarre de host se documenta y prueba junto con el resto en MT-4.
- **MT-5 → `platform.ts` usa el cliente base a propósito** (es plataforma, no datos de tenant). Debe
  quedar en la **allowlist** explícita del lint/CI anti-fuga, con justificación, no como excepción
  silenciosa.

### D-3 · Reinterpretación de MT-1 según la decisión 3

Dos cortes distintos, no uno:

1. **`Tenant.activo` = corte duro (kill switch del SUPERADMIN).** `activo === false` →
   **no servible**: web pública `notFound()` y API de reservas `404`/`503`. Es la palanca para
   apagar por completo una barbería (impago grave, baja, abuso).
2. **Estado de suscripción = control de *módulos*, no de visibilidad.** Un tenant `activo` con
   suscripción `SUSPENDIDA`/`EN_MORA` **sigue mostrando su sitio**, pero sus *features* se resuelven
   con `resolveFeatures` (SUSPENDIDA → conjunto vacío). En la práctica: el sitio informativo carga,
   pero **la reserva pública se apaga** si la feature de reservas queda deshabilitada (respuesta
   amable “reservas no disponibles por ahora”, no un 404).
3. **Sin fila de `Subscription`**: el tenant es **servible** (decisión de DAG), con features por
   defecto del plan base mientras no haya suscripción; nunca con módulos de pago encendidos.

> **Checkpoint MT-0:** esta regla de negocio se confirma con DAG al cerrar el inventario, **antes**
> de la migración de `Tenant.activo`, porque cambia el helper `isTenantServable` / el gate de la API.

### D-4 · Consideraciones adicionales de la revisión (de la auditoría de Claude)

| ID | Consideración | Dónde se atiende |
| -- | ------------- | ---------------- |
| C-A | `Tenant.configuracion` **ya** guarda `recordatorios` y fidelización. Escribir `branding`/`site` con un `update` ingenuo **borraría** esas claves. | MT-2: helpers con **merge namespaced** (`configuracion.branding`, `.site`, `.recordatorios`, `.loyalty`…) + test que prueba que un cambio de marca no pisa recordatorios. |
| C-B | `aboutHtmlOrText` como HTML y colores inyectados como CSS vars son **vectores XSS / CSS-injection** (un color malicioso rompe fuera del `<style>`). | MT-2/MT-3: validación estricta de color (regex/allowlist), **texto plano o sanitizado** (no HTML libre), y **fuentes desde allowlist** de familias ya empacadas (Marcellus/Hanken), no familias arbitrarias. |
| C-C | El **clasificador de auto-mode bloquea** los scripts que siembran/mutan la BD desde el Bash de Claude. | Verificación de bloques con datos: por **UI en navegador** (flujo propio de la app) o DAG corre `pnpm db:seed` / `pnpm --filter @barberia/db test:int`. El seed del **tenant B** (MT-3) se escribe en el archivo de seed y lo ejecuta DAG, no un script ad-hoc. |
| C-D | Habeas data (MT-7.8): el purge/export debe cubrir **todas** las tablas con PII, no solo `Customer`. | Inventario PII: `Customer`, `Consent`, `MessageLog`/`Conversation`, `UsageCost`, `StyleAnalysis`, `AuditLog`, `PhoneVerification`. |
| C-E | Rate limit en memoria (MT-7.2) es débil en Next multi-worker/efímero. | Se implementa el mínimo en memoria y se **documenta** explícitamente que el límite real necesita Redis (enlace MT-6.3). |

### MT-SA.2 · Alta del ADMIN inicial de un tenant (nuevo entregable — decisión 2)

**Problema:** el SUPERADMIN ya crea barberías, pero **nadie puede entrar a administrarlas** (solo el
seed crea usuarios). Cabo suelto real.

**Qué hacer:**

1. Acción SUPERADMIN en la ficha del tenant: “Crear administrador inicial” (nombre + email).
2. **Claude/Sistema nunca fija la contraseña.** Dos opciones (elegir la más barata que ya soporte
   Better Auth en el repo):
   - **A)** Invitación por correo con enlace de un solo uso para que el ADMIN fije su contraseña.
   - **B)** Contraseña temporal aleatoria que el sistema **no** muestra a Claude, entregada por el
     canal que DAG decida, con cambio obligatorio al primer ingreso.
3. Crea el `User` con `role = ADMIN`, `tenantId` del tenant, respetando `User.email @unique` global
   (choca con MT-6.5: si el email ya existe en otro tenant, error claro hasta decidir memberships N:N).
4. Queda enlazado con MT-4 (en qué host inicia sesión ese ADMIN).

**Criterio de cierre:** desde el panel SUPERADMIN se da de alta una barbería **y** su ADMIN inicial,
y ese ADMIN puede iniciar sesión y ver su panel aislado. Commit: `feat(panel): alta de administrador
inicial por tenant desde SUPERADMIN`.

---

## Anexo A — Inventario inicial de hardcodes / huecos

> Completar/ajustar en MT-0. Snapshot ampliado (auditoría + huecos de la v1 del plan):

| Ítem | Ubicación | Riesgo | Bloque |
| ---- | --------- | ------ | ------ |
| Maps `SERVICE_IMG` / `SERVICE_DESC` por id demo | `apps/web/src/app/(public)/page.tsx` | White-label | MT-2/3 |
| Maps `BARBER_IMG` / `BARBER_ROL` por id demo | mismo | White-label | MT-2/3 |
| WhatsApp fijo `573000000000` | mismo | White-label / ops | MT-2/3 |
| Textos/hero/JSON-LD en código | mismo | White-label | MT-2/3 |
| Literal `"barberia-demo"` en home | `(public)/page.tsx` | Dev/prod hygiene | MT-1/3 |
| Tokens de marca globales | `sitio.css` / `staff.css` | White-label | MT-3 (+ MT-7.9 panel opcional) |
| API reservas sin check SUSPENDIDA/features | `apps/web/src/app/api/reservas/*` | Negocio | MT-1 |
| Resolución sin `Tenant.activo` | `resolveTenantByHost` / `resolveRequestTenant` | Negocio | MT-1 |
| `www` / slugs reservados / forwarded host | `tenant.ts` | Resolución | MT-7.1 |
| Sesión no vs host + cookies multi-host | session / Better Auth | Confusión / auth | MT-4 |
| Cliente base bypasea RLS | `createPrismaClient` + apps | Fuga si hay olvido | MT-5 |
| Falta test IDOR API ids cruzados | api/reservas | Seguridad | MT-5 |
| Checklist RLS en migraciones nuevas | proceso | Seguridad | MT-5 |
| `User.email` unique global | `schema.prisma` | Multi-membership | MT-6 decisión |
| Crons cross-tenant con base | `reminders.ts`, `report-schedules.ts` | OK si disciplina | MT-5 review |
| Sin rate limit API pública | api/reservas | Abuse / blast | MT-7.2 |
| Pooling vs `SET LOCAL` RLS | ops / Prisma | Prod RLS | MT-7.3 |
| Secrets WA/SMTP por tenant | integrations | Pre-multi-WA | MT-7.4 |
| Logs sin `tenantId` | web/worker | Ops | MT-7.5 |
| Sin Redis/S3 aún (contrato prefijos) | — | Preventivo | MT-6 |
| Deploy compartido | monorepo / runtime | Blast radius | MT-6 + MT-7.6 |
| AuditLog en denegaciones | db/web | Forense | MT-7.7 |
| Habeas data export/purge | cumplimiento | Ley 1581 | MT-7.8 |

---

## Anexo B — Respuesta corta al argumento “monorepo totea producción”

- **Monorepo** = organización del código.
- **Multi-tenant** = aislamiento de datos (aquí: `tenantId` + app layer + RLS).
- **Runtime compartido** = un deploy sirve a muchos (normal en SaaS).

Mitigamos el “toteo” con: tests de aislamiento, gates de tenant, feature flags, white-label por datos, enforcement CI, rate limits, logs por tenant y runbook de rollback — **no** partiendo el repo por cliente.

---

## Anexo C — Fuera de alcance de implementación ahora (pero NO ignorado)

Estas cosas **no** se construyen completas en este hardening; quedan con **diseño/ADR/runbook** o etapa posterior. Si no hay decisión escrita, el DoD global **no** cierra.

| Tema | Qué sí hacer ahora | Qué queda para después |
| ---- | ------------------ | ---------------------- |
| Rediseño visual “bonito” | Sitio data-driven (MT-3) | Pulido UX post-blindaje |
| SEO profundo (radar) | metadata desde config (MT-3) | Etapa SEO |
| WhatsApp webhook / Flows | ADR secrets + `whatsappPhoneId` (MT-7.4) | Etapa 3 PROYECTO |
| Caddy / VPS / CI deploy real | Runbook + pooling notes | Etapa despliegue |
| Memberships N:N | Decisión A/B (MT-6) | Solo si eligen B |
| Redis/S3 reales | Contrato de claves/prefijos | Cuando existan |
| Composite FK `(tenantId,id)` | Deuda anotada | Si hay evidencia |
| Canary multi-instancia | Checklist rollback | Etapa despliegue |
| UI habeas data para admin | Diseño + stub | Cumplimiento UX |

---

## Anexo D — Cómo saber que “está blindado”

Checklist ejecutivo para DAG (sí/no):

1. ¿Puedo dar de alta un segundo cliente solo con BD/panel, sin tocar React/CSS de marca?
2. ¿Un tenant suspendido/inactivo es invisible para reservas?
3. ¿Un id de barbero/cliente de A pegado en API/panel de B no filtra datos?
4. ¿El staff de A no puede usar el panel en el dominio de B?
5. ¿CI falla si alguien consulta modelos de negocio sin `withTenant`?
6. ¿Toda migración nueva tiene checklist RLS?
7. ¿La API pública tiene rate limit y logs con `tenantId`?
8. ¿Existe runbook de alta + rollback + decisión de secrets/email?
9. ¿La matriz del inicio está toda en Hecho o Decisión escrita?
