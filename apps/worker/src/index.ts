import { PgBoss } from "pg-boss";

import {
  createPrismaClient,
  generateScheduledReports,
  processDueRatingRequests,
  processDueReminders,
  processDueWinback,
} from "@barberia/db";
import { createIntegrations } from "@barberia/integrations";
import { JOB_NAMES, type TestEchoPayload } from "@barberia/jobs";

import { env } from "./env.js";
import { logEvent } from "./obs.js";

/**
 * Punto de entrada del worker (§8): arranca pg-boss sobre el mismo PostgreSQL,
 * registra el trabajo de prueba de la Etapa 0 y el cron de **recordatorios de cita** (§6/§8.5).
 * Las demás colas reales (calificación, cumpleaños, reportes programados) se añaden en etapas siguientes.
 */
async function main(): Promise<void> {
  const boss = new PgBoss(env.DATABASE_URL);
  // Cliente BASE (plataforma) e integraciones: en desarrollo, mensajería simulada.
  const prisma = createPrismaClient({ connectionString: env.DATABASE_URL });
  const integrations = createIntegrations();

  boss.on("error", (error) => {
    console.error("[worker] error de pg-boss:", error);
  });

  await boss.start();
  console.log("[worker] pg-boss iniciado");

  // --- Trabajo de prueba ---
  await boss.createQueue(JOB_NAMES.TEST_ECHO);
  await boss.work<TestEchoPayload>(JOB_NAMES.TEST_ECHO, async (jobs) => {
    for (const job of jobs) {
      console.log(
        `[worker] echo recibido: "${job.data.message}" (encolado ${job.data.enqueuedAt})`,
      );
    }
  });

  // --- Cron de prueba (cada minuto) ---
  await boss.createQueue(JOB_NAMES.TEST_CRON);
  await boss.work(JOB_NAMES.TEST_CRON, async () => {
    console.log(`[worker] cron de prueba disparado: ${new Date().toISOString()}`);
  });
  await boss.schedule(JOB_NAMES.TEST_CRON, "* * * * *");

  // --- Recordatorios de cita (cada 15 min) ---
  await boss.createQueue(JOB_NAMES.SEND_REMINDERS);
  await boss.work(JOB_NAMES.SEND_REMINDERS, async () => {
    try {
      const r = await processDueReminders({ base: prisma, messenger: integrations.messaging });
      if (r.due > 0 || r.failed > 0) {
        logEvent("job.recordatorios", {
          enviados: r.sent,
          fallidos: r.failed,
          omitidos: r.skipped,
          enVentana: r.due,
        });
      }
    } catch (error) {
      console.error("[worker] error procesando recordatorios:", error);
      throw error; // deja que pg-boss registre el fallo del trabajo
    }
  });
  await boss.schedule(JOB_NAMES.SEND_REMINDERS, "*/15 * * * *");
  // Una corrida inmediata al arrancar (útil en desarrollo).
  await boss.send(JOB_NAMES.SEND_REMINDERS, {});

  // --- Reportes programados (una vez al día; ~07:00 en Bogotá = 12:00 UTC) ---
  await boss.createQueue(JOB_NAMES.SEND_SCHEDULED_REPORTS);
  await boss.work(JOB_NAMES.SEND_SCHEDULED_REPORTS, async () => {
    try {
      const r = await generateScheduledReports({ base: prisma, mail: integrations.mail });
      if (r.due > 0) {
        logEvent("job.reportes_programados", {
          enviados: r.sent,
          fallidos: r.failed,
          omitidos: r.skipped,
          programadosHoy: r.due,
        });
      }
    } catch (error) {
      console.error("[worker] error generando reportes programados:", error);
      throw error;
    }
  });
  // Nota: NO se corre al arranque (evita duplicar el envío diario si el worker reinicia).
  await boss.schedule(JOB_NAMES.SEND_SCHEDULED_REPORTS, "0 12 * * *");

  // --- Solicitudes de calificación post-servicio (§6.4; cada 30 min) ---
  const ratingBaseUrl = (tenant: { dominio: string | null; slug: string }): string =>
    tenant.dominio
      ? `${env.PUBLIC_PROTOCOL}://${tenant.dominio}`
      : `${env.PUBLIC_PROTOCOL}://${tenant.slug}.${env.PUBLIC_ROOT_DOMAIN}`;
  await boss.createQueue(JOB_NAMES.SEND_RATING_REQUESTS);
  await boss.work(JOB_NAMES.SEND_RATING_REQUESTS, async () => {
    try {
      const r = await processDueRatingRequests({
        base: prisma,
        messenger: integrations.messaging,
        secret: env.BETTER_AUTH_SECRET,
        baseUrlFor: ratingBaseUrl,
      });
      if (r.due > 0 || r.failed > 0) {
        logEvent("job.calificaciones", {
          enviadas: r.sent,
          fallidas: r.failed,
          omitidas: r.skipped,
          candidatas: r.due,
        });
      }
    } catch (error) {
      console.error("[worker] error solicitando calificaciones:", error);
      throw error;
    }
  });
  await boss.schedule(JOB_NAMES.SEND_RATING_REQUESTS, "*/30 * * * *");
  await boss.send(JOB_NAMES.SEND_RATING_REQUESTS, {});

  // --- "Te extrañamos" (§6.4; diario ~08:00 en Bogotá = 13:00 UTC) ---
  await boss.createQueue(JOB_NAMES.SEND_WINBACK);
  await boss.work(JOB_NAMES.SEND_WINBACK, async () => {
    try {
      const r = await processDueWinback({
        base: prisma,
        messenger: integrations.messaging,
        baseUrlFor: ratingBaseUrl,
      });
      if (r.due > 0 || r.failed > 0) {
        logEvent("job.winback", {
          barberias: r.tenants,
          enviados: r.sent,
          fallidos: r.failed,
          omitidos: r.skipped,
          candidatos: r.due,
        });
      }
    } catch (error) {
      console.error("[worker] error en 'te extrañamos':", error);
      throw error;
    }
  });
  // NO se corre al arranque (evita reenvíos si el worker reinicia varias veces al día).
  await boss.schedule(JOB_NAMES.SEND_WINBACK, "0 13 * * *");

  // Encola un echo de arranque para verificar el procesamiento de extremo a extremo.
  await boss.send(JOB_NAMES.TEST_ECHO, {
    message: "hola desde el arranque del worker",
    enqueuedAt: new Date().toISOString(),
  } satisfies TestEchoPayload);
  console.log("[worker] trabajo de prueba encolado");

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`[worker] recibido ${signal}, deteniendo pg-boss...`);
    await boss.stop();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error) => {
  console.error("[worker] fallo al arrancar:", error);
  process.exit(1);
});
