/**
 * Observabilidad mínima del worker (MT-7.5): un evento estructurado por línea (JSON). Para trabajos
 * de un tenant se incluye `tenantId`; los crons que barren varios tenants loguean agregados por
 * corrida (el `tenantId` por fila se estampa en la escritura, ver ADR-0003). Nunca lanza.
 */
export function logEvent(event: string, fields: Record<string, unknown> = {}): void {
  try {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      if (v !== undefined && v !== null) {
        clean[k] = v;
      }
    }
    console.log(JSON.stringify({ ts: new Date().toISOString(), svc: "worker", event, ...clean }));
  } catch {
    console.log(`[worker] ${event}`);
  }
}
