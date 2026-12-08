# Brief de trabajo — Carril B (Gemini)

> Orden de asignación emitida por **orquesta**. Fuente de verdad del producto: `docs/PROYECTO.md`.
> Estado y coordinación: `docs/orquestacion/ESTADO.md`. Léelos ambos antes de codificar.

## Tu carril: Infra + UI + Docs (desacoplado de la base de datos)

Eres dueño **solo** de estas carpetas:

- `infra/` — Docker y proxy de desarrollo.
- UI **presentacional** de `apps/web` — layout, shell del panel, tema Tailwind, componentes shadcn/ui, páginas públicas estáticas de la sección 5 (maquetado).
- `docs/` — README y borrador de CLAUDE.md, textos de plantillas de WhatsApp (`infra/whatsapp/templates/`), plantilla de política de datos.

## Qué NO tocar (es del carril A — Claude Code)

- `packages/db`, `packages/core`, `packages/jobs`, `apps/worker`.
- Servidor/auth y rutas API de `apps/web` (todo lo de `app/api/**`, `lib/auth`, acceso a datos).
- **Migraciones y esquema Prisma.** No crees ni corras migraciones.
- Cualquier archivo raíz del monorepo (`package.json` raíz, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig` base): **ya vienen del scaffold; no los edites.**

## Dependencia dura

**No empieces a codificar hasta el SYNC 0** (scaffold + contratos en `main`). Hasta entonces: clona, lee `PROYECTO.md` y prepara. Cuando `ESTADO.md` marque SYNC 0 listo, construye la UI contra el stub `useSession()` mockeado que publicará el contrato (no contra el auth real).

## Convenciones (obligatorias)

- **Commits en español**, formato Conventional Commits: `feat: …`, `chore: …`, `docs: …`, `style: …`.
- Código, nombres y tipos **en inglés**; textos visibles al usuario en **español de Colombia**.
- Usa las **versiones de la sección 8.4** de `PROYECTO.md`. Si alguna no es estable o choca al instalar, **no la cambies por tu cuenta**: déjalo anotado en `ESTADO.md` y avísale a DAG para que orquesta lo resuelva.
- Accesibilidad WCAG 2.2 AA en la UI; 4 estados siempre (vacío, cargando, error, lleno).

## Flujo git

```bash
# Clonar en carpeta propia (NO la misma que usa Claude Code)
git clone https://github.com/damadogar/BarberiaUno-Towers.git BarberiaUno-Towers-gemini
cd BarberiaUno-Towers-gemini
# Tras SYNC 0:
git checkout main && git pull
git checkout -b etapa-0/infra-ui-docs
# ...trabajas, commits pequeños en español...
git push -u origin etapa-0/infra-ui-docs   # luego abres PR a main
```

## Tareas asignadas — Etapa 0

| ID             | Tarea                                                                                                                                                              | Hecho cuando                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| **E0.2-infra** | `infra/docker-compose.dev.yml` con **PostgreSQL 18** para desarrollo local (una sola base; pg-boss usará la misma). Variables por `.env` (no secretos en el repo). | `docker compose -f infra/docker-compose.dev.yml up` levanta Postgres y el carril A puede conectarse |
| **E0.8-ui**    | Shell del panel en `apps/web`: layout, navegación por rol, tema Tailwind + shadcn/ui, pantalla de login (visual), contra `useSession()` **mockeado**.              | El panel renderiza con los 4 estados y navegación por rol, sin depender del auth real               |
| **E0.10-docs** | Borrador de `README.md` (cómo levantar en local) y de `CLAUDE.md` raíz (resumen, comandos, convenciones, regla de leer `PROYECTO.md`).                             | Ambos borradores listos para que orquesta los complete en el cierre                                 |

## Cómo reportar avance

Al terminar cada tarea: commit en español, push a tu rama, y **añade una línea a la bitácora de `ESTADO.md`** (`fecha · gemini · qué hiciste`). Para bloqueos o dudas de contrato, anótalo en `ESTADO.md` y avísale a DAG.
