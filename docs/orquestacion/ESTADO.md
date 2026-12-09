# Tablero de orquestación — BarberIA

> Lo mantiene **orquesta** (terminal Claude Code). Es el canal **asíncrono** entre los dos
> carriles de trabajo. No hay chat en vivo entre Claude Code y Gemini: la coordinación
> ocurre por **git** (ramas/PR) y por este archivo. El usuario (DAG) hace de relé para lo urgente.

## Carriles y ramas

| Carril                                       | Herramienta | Rama                    | Dueño de                                                                                                                    |
| -------------------------------------------- | ----------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **A — Columna datos/backend** (ruta crítica) | Claude Code | `etapa-0/datos-backend` | `packages/db`, `packages/core`, `packages/jobs`, `apps/worker`, servidor/auth de `apps/web`, seed, tests de aislamiento     |
| **B — Infra + UI + docs** (desacoplado)      | Gemini      | `etapa-0/infra-ui-docs` | `infra/`, UI presentacional de `apps/web` (layout, shell del panel, tema, componentes, páginas públicas estáticas), `docs/` |

`main` es la base compartida. Cada carril ramifica desde `main` y mergea por PR. **Nadie toca el paquete del otro.** Solo el carril A crea/corre migraciones.

## Contrato congelado (borde entre carriles)

Se publicará aquí tras el **SYNC 0** (scaffold en `main`): tipos de sesión/roles y stub `useSession()` mockeado para que la UI de B compile sin el auth real, y nombres/tipos de jobs en `packages/jobs`. Cambios al contrato pasan por orquesta y se re-congelan con nota en la bitácora.

## Puntos de sincronización

- [ ] **SYNC 0 — Scaffold + contratos en `main`.** Lo hace el carril A. Hasta que esté, el carril B **no codifica** (puede clonar, leer `PROYECTO.md` y preparar). _Estado: pendiente._
- [ ] **SYNC 1 — Integración + cierre Etapa 0.** Lo hace el carril A: cablea UI real al auth, corre seed y tests de aislamiento, levanta todo con un comando.

## Estado actual

> **Ejecución en paralelo con Gemini POSPUESTA** (decisión de DAG, 2026-12-06). Por ahora
> todo se ejecuta en **un solo carril** (Claude Code), de forma orquestada con el equipo
> enterprise. El `BRIEF-GEMINI.md` queda listo para cuando se retome el paralelo.

- 2026-12-08 — Etapa 0 en un solo carril (Claude Code). Hecho: E0.1 scaffold, E0.3 esquema, E0.2 infra+worker con migración, E0.4 acceso multi-tenant (app-layer + RLS + `withTenant`), E0.5 Better Auth + roles, E0.6 feature flags + planes/suscripciones, E0.7 seed barbería demo (idempotente), E0.8 app Next.js + panel con login por rol, E0.9 tests de aislamiento multi-tenant + arranque en un comando, E0.10 CLAUDE.md + README. **Etapa 0 (Fundaciones) COMPLETA.** Etapa 1 (motor de agenda y web) en curso: E1.1 motor de disponibilidad (puro) y E1.2 capa de datos de agenda hechos. Sigue: E1.3 (API de reservas: disponibilidad, apartar, verificar celular por código, confirmar).

## Bitácora

- 2026-12-06 · orquesta · Repo inicializado y publicado; creado tablero y brief de Gemini.
- 2026-12-06 · eneida · E0.1 scaffold del monorepo (pnpm+turbo+config) en `main`; typecheck/test/lint verdes.
- 2026-12-07 · andulfo · E0.3 esquema Prisma (§9, 26 modelos, multi-tenant) válido y cliente generado; `prisma.config.ts` para Migrate. Pendiente migración+seed (requiere Docker).
- 2026-12-07 · baluarte+motor · E0.2 `infra/docker-compose.dev.yml` (PostgreSQL 18, puerto host 5433 por colisión con un PG local en 5432) y worker con pg-boss (trabajo de prueba + cron) verificados. Migración inicial `init` aplicada (27 modelos). `datasource.url` en `prisma.config.ts` para Migrate.
- 2026-12-07 · motor+eneida · E0.4 capa de acceso multi-tenant (`packages/db/src/tenant.ts`): `createTenantClient` inyecta/filtra `tenantId` en toda operación (incl. findUnique/update/delete por `extendedWhereUnique`), `resolveTenantByHost` por dominio/subdominio. 10 tests unitarios + aislamiento verificado contra la BD.
- 2026-12-07 · andulfo+destroyer · RLS de Postgres (migración `tenant_rls`): rol `barberia_app` sin login ni bypass; `createTenantClient` fija `SET LOCAL ROLE` + `app.current_tenant_id` por transacción; política `tenant_isolation` (USING+WITH CHECK) en las 27 tablas. Verificado: vista, consulta cruda, WITH CHECK y deny-por-defecto; el dueño omite RLS.
- 2026-12-07 · motor · `withTenant(base, tenantId, fn)`: transacción atómica de un tenant (fija rol+GUC una sola vez, scoping aplicado). Cierra el hueco del `$transaction` interactivo. Verificado: commit/rollback atómico + aislamiento por RLS en consulta cruda. Sin cabos sueltos en la capa multi-tenant.
- 2026-12-09 · andulfo+motor · E1.2 capa de datos de agenda (`packages/db/src/agenda.ts`): `getAvailableSlots` (lee config paso/colchón, horario semanal + excepciones LIBRE/HORARIO_ESPECIAL/BLOQUEO + citas + apartados vigentes, convierte UTC↔local con el helper de zona horaria de `core`, y llama al motor), `holdSlot` (apartado de 10 min con token), `createAppointment` (re-valida y crea) y `releaseExpiredHolds`. Migración `agenda_config` (Tenant.pasoAgendaMin/colchonMin, Barber.colchonMin, enum BLOQUEO) y `appointment_exclusion` (constraint GiST `tstzrange` anti-doble-reserva, defensa en profundidad). 4 pruebas de integración (disponibilidad, apartado retira hora, cita + rechazo de doble-reserva, día LIBRE). Consultas secuenciales dentro de la transacción (pg no admite concurrencia en una conexión).
- 2026-12-08 · eneida+motor+amado · E1.1 motor de disponibilidad (puro, `packages/core/src/scheduling`): utilidades de intervalos (merge/subtract) y `generateSlots`/`isSlotAvailable` que combinan paso de agenda + duración + colchón + ocupados + "ahora" (todo en minutos locales; la conversión UTC/zona horaria va en la capa de datos, E1.2). 19 pruebas (día normal, colchón, citas con colchón, back-to-back, jornada partida, hoy, día libre, bloqueos). Modelo de granularidad: paso (def. 15) + duración por servicio + colchón (def. 10), configurables.
- 2026-12-08 · docpower · E0.10 cierre de Etapa 0: `CLAUDE.md` (guía operativa para agentes: stack, comandos, reglas multi-tenant, auth, feature flags, convenciones y principio "sin huecos") y `README.md` ampliado (requisitos, arranque con `pnpm dev:up`, usuarios demo, scripts, arquitectura y variables de entorno). Commit `style:` aparte: `.prettierignore` + formato Prettier de todo el repo (deja `pnpm format:check` verde).
- 2026-12-08 · amado+destroyer+baluarte · E0.9 aislamiento + arranque en un comando: 5 pruebas de integración (`packages/db/src/tenant.int.test.ts`, `pnpm --filter @barberia/db test:int`) que prueban contra la BD que una barbería no ve ni escribe datos de otra —lectura filtrada, `findUnique` cruzado = null, el tenant del cliente sobre-escribe el payload, RLS deny-by-default y `WITH CHECK` que rechaza escritura cruda cruzada—. Aisladas del `pnpm test` por defecto (vitest config propia) para no exigir Postgres en CI. `pnpm dev:up` (scripts/dev-up.mjs): Docker up → migraciones → seed demo → seed usuarios → web+worker. Verificado de punta a punta.
- 2026-12-08 · farola+motor+uxuifull · E0.8 app `apps/web` (Next.js 15.5 App Router + React 19 + Tailwind v4 + primitivas shadcn): handler de Better Auth en `/api/auth/[...all]`, login por email/clave, layout de panel protegido (redirige a `/login` sin sesión), navegación con gating por rol + feature flags (`getEnabledFeatures`), y resumen con conteos SCOPED por tenant (`withTenant`). Script `seed:users` siembra el personal por rol (SUPERADMIN/ADMIN/ASESOR/BARBERO) con Better Auth — cierra el hueco diferido de E0.7. Verificado: build de producción OK, y smoke de runtime (login 200 → `/panel` 200 con datos del tenant → `/panel` anónimo 307 a `/login`). Nota: `db`/`auth` pasan a imports sin extensión (como `core`) para transpilar como fuente en el bundler.
- 2026-12-08 · andulfo · E0.7 seed de barbería demo (`packages/db/prisma/seed.ts`): tenant Premium con suscripción activa, 5 barberos (4 turno fijo + 1 variable), 4 servicios, 20 barber-service, 24 horarios L–S, 20 clientes con celular E.164. Idempotente por IDs estables (upsert); solo datos de dominio. Los usuarios de login por rol se siembran en E0.8 (evita el ciclo db→auth→db). Verificado con doble corrida (sin duplicados).
- 2026-12-08 · motor+andulfo+tompo · E0.6 feature flags + planes: catálogo de 12 módulos y matriz plan→features (§2) en `packages/core/src/features` (resolver puro: plan + estado de suscripción + overrides de `tenant_features`; SUSPENDIDA desactiva todo); helper `getEnabledFeatures`/`isFeatureEnabledForTenant` en `packages/db`. 9 tests puros + verificación contra la BD.
- 2026-12-07 · motor+destroyer · E0.5 Better Auth (`packages/auth`, `better-auth` 1.7.30): login email+contraseña con adapter de Prisma sobre el cliente base; modelos `Session`/`Account`/`Verification` (migración `better_auth`, no-scoped); `tenantId`/`role`/`barberId` propagados en la sesión; guardas `hasRole`/`assertRole`. Alineados los valores de `StaffRole` de `core` a MAYÚSCULAS (enum de la BD). Verificado contra la BD (alta, hash, sesión, login, rechazo) + 5 tests de guardas.
