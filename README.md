# BarberIA · BarberiaUno - Towers

Plataforma SaaS multi-barbería: agendamiento por WhatsApp con IA, web de reservas con SEO local y
panel de gestión (agenda, barberos, clientes, fidelización, reportes, comisiones y ranking), con
funciones Premium de IA. Multi-tenant sobre una sola base de datos, aislada por `tenantId`.

- Documento maestro: [docs/PROYECTO.md](docs/PROYECTO.md)
- Guía para agentes (Claude Code): [CLAUDE.md](CLAUDE.md)
- Estado y bitácora: [docs/orquestacion/ESTADO.md](docs/orquestacion/ESTADO.md)
- Decisiones de arquitectura: [docs/adr/](docs/adr/) · Diagramas: [docs/diagramas/](docs/diagramas/)

## Requisitos

- **Node ≥ 24** y **pnpm 12** (`corepack enable` instala la versión fijada en `packageManager`).
- **Docker Desktop** (para la base de datos PostgreSQL 18 de desarrollo).

## Arranque rápido

```bash
cp .env.example .env            # ajusta BETTER_AUTH_SECRET con un valor largo y aleatorio
pnpm install
pnpm dev:up                     # Docker + migraciones + seed + web + worker
```

`pnpm dev:up` deja la web en **http://localhost:3000** (el worker queda procesando trabajos de
pg-boss). Para detener los contenedores: `pnpm dev:down`.

### Usuarios de demostración

Tras el seed, estos usuarios del personal entran al panel (contraseña: `Barberia2026*`):

| Correo                  | Rol        | Tenant        |
| ----------------------- | ---------- | ------------- |
| `superadmin@demo.local` | SUPERADMIN | — plataforma  |
| `admin@demo.local`      | ADMIN      | Barbería Demo |
| `asesor@demo.local`     | ASESOR     | Barbería Demo |
| `barbero@demo.local`    | BARBERO    | Barbería Demo |

> Son credenciales de desarrollo. No usar en producción.

## Scripts

| Comando                                      | Qué hace                                                       |
| -------------------------------------------- | -------------------------------------------------------------- |
| `pnpm dev:up` / `pnpm dev:down`              | Entorno de desarrollo completo / detener contenedores          |
| `pnpm dev`                                   | web + worker (sin tocar la base de datos)                      |
| `pnpm build`                                 | compila todos los paquetes y apps                              |
| `pnpm typecheck` / `pnpm test` / `pnpm lint` | verificaciones (las pruebas por defecto no requieren Postgres) |
| `pnpm format`                                | formatea con Prettier                                          |
| `pnpm --filter @barberia/db test:int`        | pruebas de aislamiento multi-tenant (**requieren Postgres**)   |
| `pnpm --filter @barberia/db db:migrate`      | crear/aplicar una migración en desarrollo                      |
| `pnpm --filter @barberia/db db:studio`       | abre Prisma Studio                                             |

## Arquitectura

- **Monorepo** pnpm + Turborepo; versiones compartidas en el catálogo de `pnpm-workspace.yaml`
  (ADR-0001).
- **Multi-tenant** con doble aislamiento (ADR-0002): inyección de `tenantId` en la capa de
  aplicación (`withTenant` / `createTenantClient`) **más** Row Level Security en PostgreSQL como
  defensa en profundidad. El aislamiento está cubierto por pruebas de integración (`test:int`).
- **Autenticación** del personal con Better Auth; la sesión lleva `role`, `tenantId` y `barberId`.
- **Feature flags por plan** y estado de suscripción (§2): Básico / Pro / Premium, con overrides por
  barbería; `SUSPENDIDA` desactiva todos los módulos.
- **Trabajos en segundo plano** con pg-boss sobre la misma base PostgreSQL.

## Estructura

```
apps/web               Next.js (App Router): panel, login, API de auth; sitio público y webhooks (en curso)
apps/worker            Node + pg-boss: cron y trabajos en segundo plano
packages/core          Reglas de negocio puras con tests (roles, feature flags, …)
packages/db            Prisma, migraciones, seed, capa multi-tenant y resolución de features
packages/auth          Better Auth (login del personal) y guards de rol
packages/integrations  WhatsApp, Claude, correo, push, PDF, Excel, gráficas (pendiente)
packages/jobs          Nombres y tipos de trabajos de pg-boss
packages/config        tsconfig, eslint y prettier compartidos
infra/                 Docker Compose de desarrollo
docs/                  PROYECTO.md, ADRs, diagramas y orquestación
```

## Variables de entorno

Definidas en `.env` en la raíz (plantilla en `.env.example`); el `.env` real **nunca** se sube al
repo:

| Variable                    | Para qué                                                       |
| --------------------------- | -------------------------------------------------------------- |
| `DATABASE_URL`              | Postgres (Prisma + pg-boss). En dev, puerto **5433** del host. |
| `POSTGRES_USER/PASSWORD/DB` | Credenciales que lee `infra/docker-compose.dev.yml`.           |
| `BETTER_AUTH_SECRET`        | Secreto de firma de sesiones (largo y aleatorio).              |
| `BETTER_AUTH_URL`           | URL base de la app (`http://localhost:3000` en dev).           |
| `NODE_ENV`                  | `development` / `production`.                                  |
