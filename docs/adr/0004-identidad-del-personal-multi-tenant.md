# ADR-0004 — Identidad del personal en multi-tenant (correo único global)

- **Estado:** Aceptado
- **Fecha:** 2026-12-11
- **Autor:** eneida (arquitectura) + motor (backend), decisión de negocio de DAG
- **Contexto de decisión:** Hardening multi-tenant — bloque MT-6.5

## Contexto

El login del personal (Better Auth) usa `User.email` **único a nivel global**. Cada `User` lleva
`tenantId`, `role` y opcional `barberId`. Consecuencia: un mismo humano **no** puede ser personal de
dos barberías con el **mismo** correo, porque el segundo alta chocaría con el unique del correo.

La pregunta de producto: ¿la plataforma necesita que una persona administre/atienda **varias**
barberías con una sola cuenta?

- Las barberías son **clientes distintos** del SaaS; su personal normalmente es distinto.
- DAG es el **SUPERADMIN** de toda la red (cuenta de plataforma, aparte del personal de cada tenant).
- El caso "una persona en dos barberías con el mismo correo" es hoy marginal.

## Alternativas consideradas

| Opción | Pros | Contras |
| --- | --- | --- |
| **A. Correo único global** (elegida) | Simple; sin migración; cero superficie nueva de aislamiento; coincide con "cada cuenta pertenece a una barbería" y con la sesión amarrada al host (MT-4) | Una persona en dos barberías necesita **un correo por barbería** |
| **B. Membresías N:N** (`User` global + `StaffMembership(tenantId, role, barberId)`) | Una cuenta, varias barberías con rol por cada una | Migración de esquema; cambios en login/selección de tenant y en la sesión; más superficie de aislamiento que probar (una sesión podría ver varios tenants); choca con la cookie host-only de MT-4 |

## Decisión

**Opción A — correo único global.** Se mantiene `User.email @unique` y la relación
**un `User` ↔ un `tenant`**. Si una persona trabaja en dos barberías, se le da de alta con un correo
distinto en cada una. No hay cambios de base ni de auth.

Esto es coherente con MT-4 (sesión del personal amarrada al host de **su** tenant, cookie host-only):
el modelo actual asume que una sesión pertenece a exactamente una barbería.

## Consecuencias

- El alta de personal (invitación de ADMIN y creación de asesor/barbero) ya valida correo no repetido
  (`isStaffEmailTaken`); el mensaje de error ("ese correo ya tiene una cuenta") es el comportamiento
  esperado, no un bug.
- **Ruta de migración a B (si en el futuro se exige)**, anotada para no cerrarnos la puerta:
  1. Nueva tabla `StaffMembership(userId, tenantId, role, barberId)` (tenant-scoped, con RLS).
  2. Mover `role`/`tenantId`/`barberId` de `User` a `StaffMembership`; `User` queda como identidad
     global (solo credenciales).
  3. Login con **selección de barbería** cuando el usuario tiene varias membresías; revisar la
     cookie host-only de MT-4 (o permitir cambio de tenant explícito).
  4. Re-ejecutar los tests de aislamiento (una sesión no debe ver datos de una barbería donde no es
     miembro).
  Es un cambio mayor; solo se emprende si un cliente real lo necesita.
