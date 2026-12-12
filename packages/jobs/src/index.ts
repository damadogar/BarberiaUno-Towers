/**
 * @barberia/jobs — nombres, datos y programación de los trabajos de pg-boss.
 * Compartido entre web (encola) y worker (procesa), para que ambos usen el mismo contrato.
 */
export const JOB_NAMES = {
  /** Trabajo de prueba de la Etapa 0: valida que pg-boss procesa trabajos encolados. */
  TEST_ECHO: "test.echo",
  /** Tarea cron de prueba de la Etapa 0: valida la programación periódica de pg-boss. */
  TEST_CRON: "test.cron",
  /** Cron de recordatorios de cita (§6 / §8.5): barre citas próximas y envía por WhatsApp. */
  SEND_REMINDERS: "reminders.send",
  /** Cron diario de reportes programados (§6.6): genera y entrega por correo a los admins. */
  SEND_SCHEDULED_REPORTS: "reports.scheduled",
  /** Cron de solicitudes de calificación (§6.4): pide calificar las citas atendidas recientes. */
  SEND_RATING_REQUESTS: "ratings.request",
  /** Cron diario "te extrañamos" (§6.4): reactiva clientes inactivos que aceptaron marketing. */
  SEND_WINBACK: "winback.send",
} as const;

export type JobName = (typeof JOB_NAMES)[keyof typeof JOB_NAMES];

/** Datos del trabajo de prueba. */
export interface TestEchoPayload {
  message: string;
  enqueuedAt: string;
}
