# ADR-0005 — Secrets e integraciones por tenant (WhatsApp / correo)

- **Estado:** Aceptado
- **Fecha:** 2026-12-11
- **Autor:** destroyer (seguridad) + eneida (arquitectura), decisión de negocio de DAG
- **Contexto de decisión:** Hardening multi-tenant — bloque MT-7.4 (previo a la Etapa WhatsApp multi-cliente)

## Contexto

Hoy las integraciones externas (WhatsApp Cloud API, SMTP, Claude) se eligen por **variables de
entorno globales** con respaldo a simuladores (ver bitácora E3.3). El `whatsappPhoneId` ya es por
tenant, pero el **token** y las credenciales de correo son de proceso.

La pregunta de producto: ¿las credenciales de WhatsApp/correo son de la **plataforma** (una cuenta
para toda la red) o **de cada barbería** (cada cliente conecta las suyas)?

## Decisión (DAG)

**Credenciales por barbería (por tenant).** Cada barbería conecta su propia cuenta de WhatsApp y su
propio correo; el sistema resuelve las credenciales **del tenant** al enviar. Es más aislado (el
abuso o el bloqueo de una cuenta no afecta a las demás) y habilita venderlo como parte del paquete
premium.

### Reglas de seguridad (obligatorias)

1. **Nunca** guardar secretos en claro. En particular, **prohibido** ponerlos en
   `Tenant.configuracion` (ese JSON se lee/edita como contenido público del sitio y se sanea para el
   navegador). Los secretos van en un **almacén aparte**:
   - Preferido: un secret manager (p. ej. del proveedor cloud) con una **referencia** por tenant
     guardada en la base (no el secreto, solo el puntero).
   - Alternativa mínima: columna cifrada con **envelope encryption** (clave de datos por tenant,
     clave maestra en el entorno/secret manager), nunca texto plano.
2. El `phoneId`/remitente (no secretos) sí pueden vivir en columnas del `Tenant`.
3. La resolución de credenciales ocurre **server-side** y por `tenantId`; nunca se exponen al cliente
   ni se escriben en logs (ver MT-7.5: los logs llevan `tenantId`, jamás tokens).
4. Si un tenant no tiene credenciales configuradas, el canal cae al **simulador** (dev) o queda
   **inactivo** con aviso (prod), sin romper el arranque (igual que hoy).

## Contrato / stub (implementación en la Etapa WhatsApp)

- `createIntegrations` evoluciona a resolver credenciales **por tenant** en el momento del envío
  (hoy arma `{messaging, mail, llm}` por entorno): una interfaz `TenantSecretsResolver` que, dado un
  `tenantId`, devuelve las credenciales descifradas (o null → simulador/inactivo).
- Mientras tanto, el modelo de datos reserva el lugar para la **referencia** cifrada por tenant; no
  se implementa el almacén cifrado en este bloque (es trabajo de la Etapa de integraciones reales).

## Consecuencias

- La Etapa WhatsApp multi-cliente parte de esta decisión: construye el almacén cifrado por tenant y
  el resolver, sin re-discutir el modelo.
- El onboarding (runbook de alta) sumará un paso "conectar WhatsApp/correo de la barbería" cuando el
  resolver exista.
- Cualquier código que toque secretos de tenant debe seguir las reglas de seguridad de arriba; el
  review lo exige.
