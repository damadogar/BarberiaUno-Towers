# CLAUDE.md — Guía operativa de BarberIA

Guía para agentes (Claude Code) que trabajen en este repositorio. El documento maestro del
producto es [docs/PROYECTO.md](docs/PROYECTO.md); el estado y la bitácora viven en
[docs/orquestacion/ESTADO.md](docs/orquestacion/ESTADO.md).

## Qué es

SaaS multi-barbería: agendamiento por WhatsApp con IA, web pública con SEO local, panel de gestión
(agenda, barberos, clientes, fidelización, reportes, comisiones, ranking) y funciones Premium de IA.
Multi-tenant: una sola base de datos, aislada por `tenantId`.

## Cómo se trabaja aquí

- **Por etapas, con visto bueno.** Se avanza por las etapas de §12 de PROYECTO.md (Etapa 0 →
  Etapa 7). Antes de cada tarea se muestra un plan corto y se espera aprobación; no adelantarse.
- **Sin huecos.** Si algo requiere ajuste, se corrige ahora; no se dejan cabos sueltos "para
  producción". Cada entrega se verifica (typecheck, tests y, cuando aplica, contra la BD real).
- **Commits en español**, formato Conventional Commits (`feat(scope): …` en español). El código,
  nombres de variables y tipos van en **inglés**; los textos de cara al usuario, en **español de
  Colombia**. La conversación con el usuario es en español.
- **Orquestación:** el trabajo lo coordina `orquesta` delegando a los agentes del equipo enterprise
  (tompo PO, eneida arquitectura, andulfo datos, motor backend, farola frontend, uxuifull UX,
  sysuniversal-ai IA, baluarte DevOps, destroyer seguridad, amado QA, certero review, radar SEO,
  docpower docs). Están disponibles como _skills_.

## Stack y layout

Monorepo pnpm (workspaces) + Turborepo. Versiones compartidas en el **catálogo** de
`pnpm-workspace.yaml` (referenciadas con `catalog:`); fijar la menor y revisar el changelog antes de
subir una mayor. Hay política de _release-age_ (supply-chain): elegir versiones ya maduras.

```
apps/web               Next.js 15 (App Router) + React 19 + Tailwind v4: panel, login, API de auth
apps/worker            Node + pg-boss: cron y trabajos en segundo plano
packages/core          Reglas de negocio puras (roles, feature flags, …) con tests sin BD
packages/db            Prisma 7, migraciones, seed, capa multi-tenant y resolución de features
packages/auth          Better Auth (login del personal) y guards de rol
packages/integrations  WhatsApp, Claude, correo, push, PDF, Excel, gráficas (pendiente)
packages/jobs          Nombres y tipos de trabajos de pg-boss
packages/config        tsconfig, eslint y prettier compartidos
infra/                 Docker Compose de desarrollo
docs/                  PROYECTO.md, ADRs, diagramas, orquestación (ESTADO.md)
```

## Comandos

```bash
pnpm install                       # instala (respeta la política de supply-chain)
pnpm dev:up                        # ENTORNO COMPLETO: Docker + migraciones + seed + web/worker
pnpm dev:down                      # detiene los contenedores de desarrollo
pnpm dev                           # web + worker (sin tocar la BD)
pnpm typecheck | pnpm test | pnpm lint | pnpm format

pnpm --filter @barberia/db test:int    # pruebas de aislamiento multi-tenant (REQUIEREN Postgres)
pnpm --filter @barberia/db db:migrate  # crear/aplicar migración en dev
pnpm --filter @barberia/db db:deploy   # aplicar migraciones (sin crear)
pnpm --filter @barberia/db db:seed     # seed de la barbería demo (idempotente)
pnpm --filter @barberia/db db:studio   # Prisma Studio
pnpm --filter @barberia/web seed:users # usuarios de login por rol (demo)
```

Lo normal para empezar el día: **`pnpm dev:up`** (requiere Docker Desktop corriendo).

## Entorno

- **Node ≥ 24**, **pnpm 12**. Zona horaria del negocio: `America/Bogota`; se almacena en UTC.
- **PostgreSQL 18** en Docker, mapeado al host en **5433** (el 5432 suele estar ocupado por un
  Postgres del host). Una sola base para datos y para pg-boss.
- Variables en `.env` de la raíz (ver `.env.example`): `DATABASE_URL`, `POSTGRES_*`,
  `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `NODE_ENV`. **El `.env` real nunca se sube al repo.**
  Prisma 7 no carga `.env` solo; cada entrypoint (prisma.config, next.config, scripts) lo carga con
  `dotenv`.

## Reglas de datos multi-tenant (ADR-0002) — críticas

- Para **cualquier** dato de un tenant, usar `withTenant(base, tenantId, fn)` (varias sentencias
  atómicas) o `createTenantClient(base, tenantId)` (operaciones sueltas). Nunca el cliente **base**
  para datos de tenant: el base es solo para plataforma (login de SUPERADMIN, `resolveTenantByHost`,
  auditoría global).
- Doble aislamiento: inyección de `tenantId` en la capa de aplicación **y** RLS en Postgres (rol
  `barberia_app`, deny-by-default, `WITH CHECK`). Toda tabla nueva se asume _tenant-scoped_ salvo
  que se registre en `TENANT_UNSCOPED_MODELS` (`Tenant`, tablas de Better Auth).
- Dinero en `Decimal`; fechas en `@db.Timestamptz(3)` (UTC); ids con `cuid()`.
- **Enforcement (MT-5):** `apps/web` y `apps/worker` **no** acceden a un modelo _scoped_ con el
  cliente base (`prisma.customer…`, `base.appointment…`). El guardia `scripts/check-tenant-access.mjs`
  (deriva los modelos del schema; corre dentro de `pnpm lint` y como `pnpm lint:tenant`) falla si
  aparece uno. En apps: funciones de `@barberia/db` que reciben `tenantId`, o `withTenant`/
  `createTenantClient`. Los crons del worker pueden barrer con el cliente base **solo** si leen
  `tenantId` de la fila origen y lo estampan en cada escritura (ver `reminders.ts`/`report-schedules.ts`).
- Aislamiento verificado en `*.int.test.ts` (`pnpm --filter @barberia/db test:int`): `tenant.int`,
  `agenda.int` e **`idor.int`** (id cruzado: catálogo, disponibilidad, apartar, fichas de
  cliente/barbero de otro tenant → vacío/null/error, nunca datos ajenos).

### Definition of Done de una migración (proceso, no opcional)

Toda migración que agregue una tabla **con datos de negocio** debe, en el mismo cambio:

1. Columna `tenantId String` + `@@index([tenantId])` + FK a `Tenant` con `onDelete: Cascade`.
2. En SQL: `ALTER TABLE "<T>" ENABLE ROW LEVEL SECURITY; ALTER TABLE "<T>" FORCE ROW LEVEL SECURITY;`
3. Policy `tenant_isolation` (`USING` + `WITH CHECK` sobre `current_setting('app.tenant_id')`),
   siguiendo el patrón de las tablas existentes.
4. `GRANT SELECT, INSERT, UPDATE, DELETE ON "<T>" TO barberia_app;`
5. Verificar con `pnpm --filter @barberia/db test:int` (deny-by-default + WITH CHECK).

Si la tabla es **unscoped** (auth/plataforma): registrarla en `TENANT_UNSCOPED_MODELS` y justificar
en el commit/PR por qué no lleva `tenantId`.

> Deuda conocida (aplazable, no bloquea): FKs compuestas `(tenantId, id)` para que la integridad
> referencial no pueda cruzar tenants. Hoy lo cubren la inyección de `tenantId` + RLS.

### Pooling y RLS (MT-7.3) — crítico en producción

La RLS depende de `SET LOCAL ROLE barberia_app` + `app.current_tenant_id` fijados **en la misma
conexión y transacción** que la consulta (lo hacen `withTenant`/`createTenantClient`). Por eso **no**
se puede poner un _transaction pooler_ (PgBouncer en `transaction` mode) delante de la app: rompería
`SET LOCAL`. En producción usar **conexión directa a Postgres** o PgBouncer en **`session` mode**.
pg-boss usa su propia conexión directa (no se enruta por un pooler de transacciones). Ver
`.env.example` (`DATABASE_URL`) y el runbook de despliegue. El `test:int` de RLS es la red de
seguridad: si el pooling rompe el aislamiento, falla.

## Auth y feature flags

- Login del personal con **Better Auth** (`packages/auth`): email + contraseña. La sesión lleva
  `role` (enum `StaffRole`: SUPERADMIN/ADMIN/ASESOR/BARBERO), `tenantId` y `barberId`. Proteger
  acciones con `hasRole`/`assertRole`.
- Módulos por plan y estado de suscripción (§2) con `resolveFeatures` (puro, en `core`) y
  `getEnabledFeatures(base, tenantId)` (desde la BD, en `db`). `SUSPENDIDA` desactiva todos los
  módulos; los overrides por tenant viven en `tenant_features`.

## Convenciones de código

- TypeScript **strict** (`verbatimModuleSyntax`): imports de tipos con `import type`.
- Imports **sin extensión** dentro de los paquetes (se transpilan como fuente TS en el bundler, tsx
  y vitest). La excepción es el cliente generado de Prisma (`../generated/client/index.js`, es `.js`
  real).
- Pruebas: unitarias **puras** (sin BD) en `*.test.ts` (corren en CI con `pnpm test`); de
  integración en `*.int.test.ts` (requieren Postgres, no entran en `pnpm test`).

## Antes de dar algo por terminado

`pnpm typecheck && pnpm test && pnpm lint` en verde; si tocaste datos, además la verificación contra
la BD (`test:int` o un script temporal que se borra). Anota el avance en `docs/orquestacion/ESTADO.md`
y haz un commit en español. Decisiones de arquitectura relevantes → un ADR en `docs/adr/`.
