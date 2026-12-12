# ADR-0006 — Habeas data (Ley 1581): export y borrado de datos por tenant

- **Estado:** Aceptado
- **Fecha:** 2026-12-11
- **Autor:** sello (GRC/privacidad) + andulfo (datos), decisión de DAG
- **Contexto de decisión:** Hardening multi-tenant — bloque MT-7.8

## Contexto

Se maneja PII bajo la **Ley 1581 de 2012** (habeas data, Colombia). El titular puede solicitar
conocer, actualizar, suprimir sus datos y revocar la autorización; el responsable (la barbería) debe
poder atenderlo, y la plataforma debe darle las herramientas. Además, al dar de baja un cliente
(tenant) hay que poder **exportar** y **borrar** sus datos.

## Inventario de PII por tenant

Todas las tablas llevan `tenantId`:

| Tabla | PII / sensibilidad |
| --- | --- |
| `Customer` | nombre, apellido, celular, correo, cumpleaños |
| `Consent` | registro de autorizaciones del cliente |
| `Conversation` | celular del cliente |
| `MessageLog` | metadatos de mensajes (no guarda el cuerpo) |
| `PhoneVerification` | celular + hash del código (nunca en claro) |
| `StyleAnalysis` | análisis de rostro (JSON) asociado a una cita |
| `UsageCost` | consumo por tenant (no personal, pero scoped) |
| `AuditLog` | eventos (puede referir `userId`/`tenantId`, sin PII de cliente) |

## Casos cubiertos

1. **Exportar** los datos de un tenant (offboarding / solicitud a la barbería).
2. **Borrar** por solicitud de supresión: borrado definitivo del tenant completo.
3. **(Futuro) Anonimizar** un cliente concreto conservando agregados de negocio (alternativa menos
   destructiva a borrar, para solicitudes de un titular individual).

## Decisión (DAG): diseño + stub interno

Se implementa un **stub interno** (sin UI aún), en `packages/db/src/habeas-data.ts`, para el
SUPERADMIN:

- `exportTenantPii(base, tenantId)` — devuelve todas las filas con PII del tenant (objeto
  serializable). Usa el cliente base **filtrando explícitamente por `tenantId`** (el base omite RLS).
- `purgeTenant(base, tenantId, { confirmTenantId })` — **borrado definitivo** del tenant y, por las
  FKs `onDelete: Cascade`, de todos sus datos. Exige confirmación (`confirmTenantId === tenantId`)
  como salvaguarda. Irreversible.

### Requisitos al exponerlo (pendiente, su etapa)

- Ambas funciones deben ir **detrás de rol SUPERADMIN** y, para `purgeTenant`, una confirmación
  explícita en la UI (escribir el nombre/slug), con registro en `AuditLog`.
- `exportTenantPii` no debe escribir a logs el contenido exportado (solo el hecho + `tenantId`).
- Añadir `anonymizeCustomer` (caso 3) cuando se construya el flujo de solicitudes de titular.
- Opcional: cifrar/firmar el export y entregarlo por un canal seguro.

## Consecuencias

- El cumplimiento queda "listo por dentro": exportar y borrar funcionan a nivel de datos; falta la
  capa de presentación/proceso (su etapa).
- `purgeTenant` es la operación más peligrosa del sistema: nunca se cablea sin rol SUPERADMIN +
  confirmación + auditoría.
- Verificado con prueba de integración sobre un tenant efímero (export trae las filas; purge las
  elimina en cascada).
