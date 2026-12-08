# ADR-0002 — Estrategia de aislamiento multi-tenant

- **Estado:** Aceptado
- **Fecha:** 2026-12-06
- **Autor:** eneida (arquitectura), orquestado por orquesta
- **Contexto de decisión:** Etapa 0 — Fundaciones (invariante #1 del sistema)

## Contexto

Una sola instalación atiende a muchas barberías (§1). Cada barbería es un _tenant_ con datos
**aislados**. Se maneja PII bajo la **Ley 1581 de 2012**. §8.5 manda: "multi-tenant por columna;
todas las tablas de negocio tienen `tenant_id`; el acceso a datos pasa por una capa que exige el
tenant; tests que prueben que una barbería no ve datos de otra". El tenant se resuelve por
**dominio** en la web y por `phone_number_id` en los webhooks de WhatsApp (§8.5).

El aislamiento entre tenants es la **invariante de mayor riesgo**: una fuga cruza datos personales
de clientes de otra barbería.

## Alternativas consideradas

| Opción                                                                                                        | Pros                                                    | Contras                                                                                                |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **A. Columna `tenant_id` + capa de acceso en la app** (Prisma Client Extension que inyecta y exige el tenant) | Lo que manda §8.5; ergonómico; testeable                | Si hay un bug en la capa, no hay segunda barrera                                                       |
| **B. Solo RLS de Postgres**                                                                                   | Garantía en la base                                     | No cumple el literal de §8.5 (capa de app); más difícil de depurar solo                                |
| **C. Columna + capa de app + RLS como defensa en profundidad** (elegida)                                      | Cumple §8.5 **y** añade una red de seguridad en la base | Hay que fijar `app.current_tenant_id` por transacción con `@prisma/adapter-pg`; cuidado con el pooling |

## Decisión

**Opción C.** Todas las tablas de negocio llevan `tenant_id`. El acceso pasa **obligatoriamente**
por una capa (Prisma Client Extension) que exige el tenant en cada operación. **Además** se activa
**RLS** en las tablas con tenant, fijando `app.current_tenant_id` por transacción. Es la opción
correcta para la versión final con PII: aunque un bug burle la capa de app, la base no deja cruzar
datos.

## Consecuencias

- La capa de acceso nunca permite una query sin `tenant_id` resuelto (se lanza error si falta).
- RLS exige ejecutar en transacción con la GUC fijada en la misma conexión (interactive transactions
  del adapter-pg). pg-boss usa su propio esquema y conexión directa, sin pooler de transacciones.
- Los tests de aislamiento (criterio de cierre de la Etapa 0) validan ambas barreras.

## Reversibilidad

Media-alta. La capa de app y la columna son el núcleo; RLS es aditivo y puede ajustarse o retirarse
sin cambiar el modelo de datos. Secuencia de implementación: capa de app primero (E0.4), RLS al
estabilizar el esquema.

## Handoffs

- **andulfo** (datos): materializa `tenant_id` en el esquema Prisma, índices y las políticas RLS.
- **motor** (backend): implementa la Prisma Client Extension y la resolución de tenant.
- **amado/certero** (QA/review): tests de aislamiento como gate de la Etapa 0.
