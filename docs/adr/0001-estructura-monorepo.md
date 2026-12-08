# ADR-0001 — Estructura de monorepo

- **Estado:** Aceptado
- **Fecha:** 2026-12-06
- **Autor:** eneida (arquitectura), orquestado por orquesta
- **Contexto de decisión:** Etapa 0 — Fundaciones

## Contexto

El sistema es **un solo código TypeScript** que corre como dos procesos (`web` Next.js y
`worker` Node.js) compartiendo la lógica de negocio (`packages/core`), según §8 y §8.7 de
`docs/PROYECTO.md`. Se necesita una estructura que permita compartir código con tipos, builds
cacheados y una sola fuente de verdad de versiones.

## Alternativas consideradas

| Opción                                    | Pros                                                                                             | Contras                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| **pnpm workspaces + Turborepo** (elegida) | Workspaces nativos, catálogo de versiones, caché de build/test/lint, ligero, es lo que fija §8.4 | Curva de configuración inicial                           |
| Nx                                        | Muy potente (generadores, graph)                                                                 | Pesado y opinado para este tamaño; no lo pide la spec    |
| npm/yarn workspaces sin orquestador       | Simple                                                                                           | Sin caché de tareas ni grafo; peor DX a medida que crece |

## Decisión

Monorepo con **pnpm workspaces + Turborepo**, estructura de §8.7
(`apps/web`, `apps/worker`, `packages/{core,db,integrations,jobs,config}`), **catálogo de pnpm**
(`pnpm-workspace.yaml`) como única fuente de versiones compartidas, y **TypeScript en modo
estricto** desde la base (`@barberia/config/tsconfig.base.json`).

## Consecuencias

- Las versiones se fijan una vez en el catálogo; los paquetes usan `catalog:`.
- `turbo` ejecuta `build`/`typecheck`/`test` por paquete con caché; `lint`/`format` corren a nivel raíz.
- Node fijado a `>=24` (ver nota de versión); pnpm a `12.26.0` vía `packageManager`/corepack.

## Reversibilidad

Alta. Cambiar de orquestador (p. ej. a Nx) o de gestor es posible sin tocar la lógica de
negocio, que vive aislada en `packages/core`.
