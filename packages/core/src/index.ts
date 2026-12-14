/**
 * @barberia/core — reglas de negocio puras (funciones puras con tests).
 * Aquí viven disponibilidad, apartados, recordatorios, comisiones, fidelización,
 * cumpleaños, ranking y estadísticas. web y worker solo las consumen.
 */
export * from "./auth/roles";
export * from "./customers-csv";
export * from "./features";
export * from "./scheduling";
export * from "./style/advisor";
export * from "./tenant";
export * from "./whatsapp/agent";
export * from "./whatsapp/booking-input";
export * from "./whatsapp/router";
export * from "./winback";
