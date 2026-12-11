import "server-only";

/**
 * Observabilidad mínima (MT-7.5): un evento estructurado por línea (JSON) a stdout, con `tenantId`
 * cuando exista. Sirve como contador simple (reservas ok/denegadas/limitadas, tenant no servible)
 * sin montar aún métricas Prometheus/OTel. Nunca lanza.
 */
export function logEvent(event: string, fields: Record<string, unknown> = {}): void {
  try {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      if (v !== undefined && v !== null) {
        clean[k] = v;
      }
    }
    console.log(JSON.stringify({ ts: new Date().toISOString(), event, ...clean }));
  } catch {
    console.log(event);
  }
}
