import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../generated/client/index.js";

// Re-exporta el cliente generado y todos sus tipos (modelos y enums).
export * from "../generated/client/index.js";

// Capa de acceso multi-tenant (ADR-0002).
export * from "./tenant";

// Resolución de feature flags por tenant (§2).
export * from "./features";

// Motor de agenda: disponibilidad, apartados y creación de citas (E1.2).
export * from "./agenda";

// Panel de agenda: listado con filtros, estados, cita manual/walk-in, bloqueos y cierre (E2.1).
export * from "./agenda-panel";

// Panel de barberos: alta/baja, edición, servicios, comisiones, horario y ficha (E2.2, §6.2).
export * from "./barbers";

// Reservas: verificación de celular por código e identificación/alta de cliente (E1.3).
export * from "./verification";
export * from "./customers";

// Panel de clientes: listado con búsqueda, ficha con historial y agregados, edición y alta (§6.4).
export * from "./customers-panel";

// Fidelización: config por barbería (corte gratis / cumpleaños), estado del cliente y cumpleaños (§6.4).
export * from "./loyalty";

// Reportes (§6.5) y ranking mensual (§6.3): ingresos, comisiones, producción, clientes, calidad.
export * from "./reports";

// Estadísticas (§6.7): tablero con indicadores, series, barras y tablas (comparación opcional).
export * from "./stats";

// Recordatorios automáticos de cita (§6 / §8.5): barrido por el worker + envío por MessagingProvider.
export * from "./reminders";

// Reportes programados (§6.6): CRUD por admin + generación/entrega por el worker (correo).
export * from "./report-schedules";

// Plataforma (§2): gestión de barberías (tenants), plan/suscripción y módulos por el SUPERADMIN.
export * from "./platform";

export * from "./staff-invites";

// Auditoría de denegaciones de acceso (MT-7.7).
export * from "./audit";

// Habeas data / Ley 1581 (MT-7.8): export y borrado de PII por tenant (stub SUPERADMIN).
export * from "./habeas-data";

// Calificación post-servicio (§6.4 / Etapa 4): token firmado, job, contexto y submit.
export * from "./ratings";

// "Te extrañamos" (§6.4 / Etapa 4): reactivación de clientes inactivos (job).
export * from "./winback";

// Secretos por barbería (E3.0): credenciales de integraciones cifradas en reposo.
export * from "./secrets";

// Agente de WhatsApp (E3.1): enrutado por número, máquina de conversación y logs.
export * from "./whatsapp";
// Reserva paso a paso por chat (E3.2): motor de flujo sobre el API de reservas.
export * from "./whatsapp-booking";

// Marca y contenido público por tenant (white-label, MT-2): lectura/escritura con merge seguro.
export * from "./tenant-config";

// Asesor de estilo (§4.6, Premium): catálogo de estilos + análisis de rostro por cita.
export * from "./style";
export * from "./whatsapp-style";

export interface CreatePrismaClientOptions {
  /** Cadena de conexión; por defecto toma process.env.DATABASE_URL. */
  connectionString?: string;
}

/**
 * Crea un PrismaClient con el driver adapter de node-postgres (Prisma 7). Es el cliente BASE
 * (sin restringir): úsalo para tareas de plataforma. Para operaciones de un tenant, envuélvelo
 * con `createTenantClient` (ADR-0002), que inyecta y filtra `tenantId` en toda consulta.
 */
export function createPrismaClient(options: CreatePrismaClientOptions = {}): PrismaClient {
  const connectionString = options.connectionString ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL no está definida: no se puede crear el cliente de Prisma.");
  }
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}
