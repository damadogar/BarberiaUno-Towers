import { evaluateWinback, FEATURES } from "@barberia/core";

import { getEnabledFeatures } from "./features";
import { parseLoyaltyConfig } from "./loyalty";
import type { PrismaClient } from "../generated/client/index.js";

/**
 * "Te extrañamos" (§6.4). Cron diario: por cada barbería con la feature LOYALTY y `winbackActivo`,
 * revisa a los clientes que **aceptaron marketing** (§355) y que superaron su frecuencia habitual
 * sin volver, y les envía un mensaje. Idempotente por **episodio**: `Customer.winbackSentAt` se
 * reenvía solo si el cliente volvió (nueva última visita) después del último aviso.
 */

export function buildWinbackMessage(input: {
  clienteNombre: string;
  barberiaNombre: string;
  url: string | null;
}): string {
  const nombre = input.clienteNombre?.trim() || "Hola";
  const cierre = input.url
    ? ` Cuando quieras volver, agenda aquí: ${input.url}`
    : " ¡Te esperamos pronto!";
  return `${nombre}, hace rato no te vemos por ${input.barberiaNombre}.${cierre}`;
}

export interface WinbackMessenger {
  sendText(message: { to: string; body: string }): Promise<unknown>;
}

export interface ProcessWinbackDeps {
  base: PrismaClient;
  messenger: WinbackMessenger;
  /** Origen público por tenant, sin ruta; si no se da, el mensaje va sin enlace. */
  baseUrlFor?: (tenant: { dominio: string | null; slug: string }) => string;
  now?: Date;
}

export interface ProcessWinbackResult {
  tenants: number;
  due: number;
  sent: number;
  failed: number;
  skipped: number;
}

export async function processDueWinback(deps: ProcessWinbackDeps): Promise<ProcessWinbackResult> {
  const now = deps.now ?? new Date();
  const result: ProcessWinbackResult = { tenants: 0, due: 0, sent: 0, failed: 0, skipped: 0 };

  const tenants = await deps.base.tenant.findMany({
    select: { id: true, nombre: true, dominio: true, slug: true, configuracion: true },
  });

  for (const t of tenants) {
    const cfg = parseLoyaltyConfig(t.configuracion);
    if (!cfg.winbackActivo) continue;

    const feats = await getEnabledFeatures(deps.base, t.id);
    if (!feats.has(FEATURES.LOYALTY)) continue;
    result.tenants++;

    const url = deps.baseUrlFor ? deps.baseUrlFor(t) : null;

    const customers = await deps.base.customer.findMany({
      where: { tenantId: t.id, aceptaMarketing: true },
      select: {
        id: true,
        nombre: true,
        celular: true,
        winbackSentAt: true,
        appointments: {
          where: { estado: "ATENDIDA" },
          select: { inicio: true },
        },
      },
    });

    for (const c of customers) {
      const visits = c.appointments.map((a) => a.inicio);
      const ev = evaluateWinback(visits, now, { fallbackDiasInactivo: cfg.winbackDiasInactivo });
      if (!ev.due || !ev.lastVisit) continue;

      // Episodio: solo si no se ha avisado, o el cliente volvió después del último aviso.
      const yaAvisado = c.winbackSentAt !== null && c.winbackSentAt >= ev.lastVisit;
      if (yaAvisado) continue;

      result.due++;

      // Reserva idempotente: el UPDATE solo gana si winbackSentAt sigue igual al valor leído.
      const claimed = await deps.base.customer.updateMany({
        where: { id: c.id, winbackSentAt: c.winbackSentAt },
        data: { winbackSentAt: now },
      });
      if (claimed.count === 0) {
        result.skipped++;
        continue;
      }

      try {
        await deps.messenger.sendText({
          to: c.celular,
          body: buildWinbackMessage({ clienteNombre: c.nombre, barberiaNombre: t.nombre, url }),
        });
        result.sent++;
      } catch {
        // Revertir para reintentar en la próxima corrida.
        await deps.base.customer
          .updateMany({ where: { id: c.id }, data: { winbackSentAt: c.winbackSentAt } })
          .catch(() => {});
        result.failed++;
      }
    }
  }

  return result;
}
