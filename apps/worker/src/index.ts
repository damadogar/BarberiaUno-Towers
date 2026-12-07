import { JOB_NAMES } from "@barberia/jobs";

/**
 * Punto de entrada del worker.
 * Pendiente (E0.2, motor/baluarte): arrancar pg-boss contra DATABASE_URL, registrar el
 * trabajo de prueba (JOB_NAMES.TEST_ECHO) y una tarea cron de prueba.
 */
function main(): void {
  console.log(`[worker] placeholder — pg-boss conectará en E0.2. Trabajo de prueba: ${JOB_NAMES.TEST_ECHO}`);
}

main();
