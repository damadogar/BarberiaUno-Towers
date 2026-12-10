/**
 * Reglas de "servibilidad" de un tenant para el sitio público y la API (MT-1 del hardening
 * multi-tenant). Funciones puras, sin dependencias de BD ni de red.
 *
 * Modelo de negocio (decisión DAG, 2026-12-10): el sitio público es la venta inicial / captación
 * y NO se apaga por el estado de la suscripción. Solo un corte duro de plataforma
 * (`Tenant.activo === false`, que fija el SUPERADMIN) deja al tenant sin servir. El estado de la
 * suscripción (p. ej. SUSPENDIDA) apaga MÓDULOS como la reserva en línea
 * (ver `resolveFeatures` + `FEATURES.AGENDA`), nunca la visibilidad del sitio.
 */
export function isTenantServable(tenant: { activo: boolean }): boolean {
  return tenant.activo === true;
}

/**
 * ¿Se permite el respaldo de desarrollo para resolver el tenant por un slug explícito
 * (`?tenant=` en la query o `DEV_TENANT_SLUG` en el entorno)? Solo fuera de producción.
 *
 * En producción el tenant se resuelve ÚNICAMENTE por host; nunca por un slug que venga del
 * cliente. Este guard es la anti-regresión de MT-1: si alguien reabre el bypass en prod, el test
 * asociado falla.
 */
export function isDevTenantFallbackAllowed(nodeEnv: string | undefined): boolean {
  return nodeEnv !== "production";
}
