# Runbook — Despliegue y rollback

Proceso de publicación (MT-7.6). El despliegue es **compartido**: un solo binario sirve a todas las
barberías, así que el radio de impacto de un cambio malo es toda la red. Mitigaciones: checklist
previo, feature flags por tenant para apagar un módulo sin re-desplegar, y un rollback simple.

## Checklist pre-deploy (obligatorio)

Antes de publicar cualquier cambio:

1. [ ] `pnpm typecheck` en verde.
2. [ ] `pnpm test` en verde (unitarias puras).
3. [ ] `pnpm lint` en verde (incluye el guardia de acceso multi-tenant, MT-5).
4. [ ] **Si hubo migración o cambio en la capa de datos:** `pnpm --filter @barberia/db test:int`
       en verde (aislamiento + RLS; es la red de seguridad del pooling, MT-7.3).
5. [ ] Migraciones aplicadas con `db:deploy` (no `db:migrate`) **antes** de levantar el binario nuevo,
       y compatibles hacia atrás (el binario viejo aún corre unos segundos durante el cambio).
6. [ ] Variables de entorno nuevas presentes en el entorno destino (ver `.env.example`).
7. [ ] Conexión a Postgres **directa o PgBouncer en modo session** (nunca transaction pooler — MT-7.3).

## Despliegue

1. Aplicar migraciones: `pnpm --filter @barberia/db db:deploy`.
2. Publicar la imagen/binario nuevo de `web` y `worker`.
3. Humo rápido en producción: cargar el sitio de una barbería real (marca correcta), entrar al panel,
   y verificar que la API de reservas responde (y **404** en un host de otro tenant).

## Apagar un módulo sin re-desplegar

Si un módulo nuevo sale defectuoso, **no** hace falta rollback de binario: desde el panel SUPERADMIN
(`Barberías → barbería → Módulos`) se puede **Desactivar** ese módulo para el/los tenant(s)
afectado(s). Útil para contener el daño mientras se prepara el arreglo.

## Rollback

1. **Código:** volver a la imagen/binario anterior (o `git revert <commit>` + re-desplegar). Preferir
   revert sobre reset para conservar historial.
2. **Migraciones:** las migraciones son hacia adelante; si una migración rompió algo, preparar una
   **migración correctiva** (no borrar la fallida del historial). Por eso el paso 4 del checklist
   (test:int antes de publicar) es obligatorio cuando hubo migración.
3. Avisar el estado en `docs/orquestacion/ESTADO.md`.

> Canary / despliegue progresivo real queda para la Etapa de despliegue (no bloquea hoy). La palanca
> de contención disponible hoy es el feature flag por tenant.
