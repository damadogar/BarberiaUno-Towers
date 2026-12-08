import { PgBoss } from "pg-boss";

import { JOB_NAMES, type TestEchoPayload } from "@barberia/jobs";

import { env } from "./env.js";

/**
 * Punto de entrada del worker (§8): arranca pg-boss sobre el mismo PostgreSQL,
 * registra un trabajo de prueba y una tarea cron de prueba (E0.2).
 * Las colas reales (recordatorios, calificación, cumpleaños, etc.) se añaden en etapas siguientes.
 */
async function main(): Promise<void> {
  const boss = new PgBoss(env.DATABASE_URL);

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

  // Encola un echo de arranque para verificar el procesamiento de extremo a extremo.
  await boss.send(JOB_NAMES.TEST_ECHO, {
    message: "hola desde el arranque del worker",
    enqueuedAt: new Date().toISOString(),
  } satisfies TestEchoPayload);
  console.log("[worker] trabajo de prueba encolado");

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`[worker] recibido ${signal}, deteniendo pg-boss...`);
    await boss.stop();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error) => {
  console.error("[worker] fallo al arrancar:", error);
  process.exit(1);
});
