// Capa de datos del panel de CLIENTES (§6.4, parte de clientes): listar con búsqueda, ficha con
// historial y agregados (gasto total, barbero preferido, inasistencias, estilos), edición y alta
// manual. La fidelización (corte gratis / cumpleaños) va aparte. Scoped por tenant (ADR-0002).
import { Prisma, type AppointmentStatus, type PrismaClient } from "../generated/client/index.js";
import { withTenant } from "./tenant";

export class CustomerError extends Error {}

function dateKeyOf(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}
function parseDateKey(key: string): Date {
  const d = new Date(`${key}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new CustomerError("Fecha inválida.");
  return d;
}
function assertBirthday(dia: number | null | undefined, mes: number | null | undefined): void {
  if (dia != null && (dia < 1 || dia > 31)) throw new CustomerError("Día de cumpleaños inválido.");
  if (mes != null && (mes < 1 || mes > 12)) throw new CustomerError("Mes de cumpleaños inválido.");
}

// ---------------------------------------------------------------------------
// Listado con búsqueda
// ---------------------------------------------------------------------------

export interface CustomerListRow {
  id: string;
  nombre: string;
  apellido: string;
  celular: string;
  clienteDesde: string | null;
  fidelizado: boolean;
  inasistencias: number;
  citasCount: number;
}

/** Lista clientes del tenant, filtrando por nombre/apellido/celular si se da `query`. */
export function listCustomers(
  base: PrismaClient,
  tenantId: string,
  opts: { query?: string; limit?: number } = {},
): Promise<CustomerListRow[]> {
  const q = opts.query?.trim();
  const take = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const where: Prisma.CustomerWhereInput = q
    ? {
        OR: [
          { nombre: { contains: q, mode: "insensitive" } },
          { apellido: { contains: q, mode: "insensitive" } },
          { celular: { contains: q } },
        ],
      }
    : {};
  return withTenant(base, tenantId, async (tx) => {
    const rows = await tx.customer.findMany({
      where,
      orderBy: [{ nombre: "asc" }, { apellido: "asc" }],
      take,
      include: { _count: { select: { appointments: true } } },
    });
    return rows.map((c) => ({
      id: c.id,
      nombre: c.nombre,
      apellido: c.apellido,
      celular: c.celular,
      clienteDesde: dateKeyOf(c.clienteDesde),
      fidelizado: c.fidelizado,
      inasistencias: c.inasistencias,
      citasCount: c._count.appointments,
    }));
  });
}

// ---------------------------------------------------------------------------
// Ficha (detalle)
// ---------------------------------------------------------------------------

export interface CustomerHistoryRow {
  id: string;
  inicio: string; // ISO
  estado: AppointmentStatus;
  servicio: string;
  barbero: string;
  valorCobrado: number | null;
  cerrada: boolean;
}

export interface CustomerDetail {
  id: string;
  nombre: string;
  apellido: string;
  celular: string;
  correo: string | null;
  cumpleanosDia: number | null;
  cumpleanosMes: number | null;
  cumpleanosAno: number | null;
  clienteDesde: string | null;
  fidelizado: boolean;
  aceptaMarketing: boolean;
  aceptaDatos: boolean;
  inasistencias: number;
  gastoTotal: number;
  citasCount: number;
  citasAtendidas: number;
  barberoPreferido: string | null;
  estilos: string[];
  historial: CustomerHistoryRow[];
}

/** Ficha de un cliente: datos, agregados e historial reciente de citas. */
export function getCustomerDetail(
  base: PrismaClient,
  tenantId: string,
  customerId: string,
): Promise<CustomerDetail> {
  return withTenant(base, tenantId, async (tx) => {
    const c = await tx.customer.findFirst({ where: { id: customerId } });
    if (!c) throw new CustomerError("El cliente no existe o no tienes acceso a él.");

    const [citas, gasto, citasCount, citasAtendidas, barberoTop] = await Promise.all([
      tx.appointment.findMany({
        where: { customerId },
        orderBy: { inicio: "desc" },
        take: 100,
        select: {
          id: true,
          inicio: true,
          estado: true,
          service: { select: { nombre: true } },
          barber: { select: { nombre: true } },
          estiloElegido: { select: { nombre: true } },
          closure: { select: { valorCobrado: true } },
        },
      }),
      tx.serviceClosure.aggregate({
        where: { asistio: true, appointment: { customerId } },
        _sum: { valorCobrado: true },
      }),
      tx.appointment.count({ where: { customerId } }),
      tx.appointment.count({ where: { customerId, estado: "ATENDIDA" } }),
      tx.appointment.groupBy({
        by: ["barberId"],
        where: { customerId },
        _count: { barberId: true },
        orderBy: { _count: { barberId: "desc" } },
        take: 1,
      }),
    ]);

    let barberoPreferido: string | null = null;
    if (barberoTop.length > 0) {
      const b = await tx.barber.findFirst({
        where: { id: barberoTop[0]!.barberId },
        select: { nombre: true },
      });
      barberoPreferido = b?.nombre ?? null;
    }

    const estilos = [
      ...new Set(citas.map((a) => a.estiloElegido?.nombre).filter((n): n is string => !!n)),
    ];

    return {
      id: c.id,
      nombre: c.nombre,
      apellido: c.apellido,
      celular: c.celular,
      correo: c.correo,
      cumpleanosDia: c.cumpleanosDia,
      cumpleanosMes: c.cumpleanosMes,
      cumpleanosAno: c.cumpleanosAno,
      clienteDesde: dateKeyOf(c.clienteDesde),
      fidelizado: c.fidelizado,
      aceptaMarketing: c.aceptaMarketing,
      aceptaDatos: c.aceptaDatos,
      inasistencias: c.inasistencias,
      gastoTotal: Number(gasto._sum.valorCobrado ?? 0),
      citasCount,
      citasAtendidas,
      barberoPreferido,
      estilos,
      historial: citas.map((a) => ({
        id: a.id,
        inicio: a.inicio.toISOString(),
        estado: a.estado,
        servicio: a.service.nombre,
        barbero: a.barber.nombre,
        valorCobrado: a.closure ? Number(a.closure.valorCobrado) : null,
        cerrada: a.closure !== null,
      })),
    };
  });
}

// ---------------------------------------------------------------------------
// Edición
// ---------------------------------------------------------------------------

export interface UpdateCustomerInput {
  nombre?: string;
  apellido?: string;
  correo?: string | null;
  cumpleanosDia?: number | null;
  cumpleanosMes?: number | null;
  cumpleanosAno?: number | null;
  fidelizado?: boolean;
  clienteDesde?: string | null; // 'YYYY-MM-DD'
  aceptaMarketing?: boolean;
}

export function updateCustomer(
  base: PrismaClient,
  tenantId: string,
  customerId: string,
  input: UpdateCustomerInput,
): Promise<{ id: string }> {
  const data: Prisma.CustomerUpdateManyMutationInput = {};
  if (input.nombre !== undefined) {
    const v = input.nombre.trim();
    if (!v) throw new CustomerError("El nombre es obligatorio.");
    data.nombre = v;
  }
  if (input.apellido !== undefined) data.apellido = input.apellido.trim();
  if (input.correo !== undefined) data.correo = input.correo?.trim() || null;
  if (input.cumpleanosDia !== undefined || input.cumpleanosMes !== undefined) {
    assertBirthday(input.cumpleanosDia, input.cumpleanosMes);
  }
  if (input.cumpleanosDia !== undefined) data.cumpleanosDia = input.cumpleanosDia;
  if (input.cumpleanosMes !== undefined) data.cumpleanosMes = input.cumpleanosMes;
  if (input.cumpleanosAno !== undefined) data.cumpleanosAno = input.cumpleanosAno;
  if (input.fidelizado !== undefined) data.fidelizado = input.fidelizado;
  if (input.aceptaMarketing !== undefined) data.aceptaMarketing = input.aceptaMarketing;
  if (input.clienteDesde !== undefined) {
    data.clienteDesde = input.clienteDesde ? parseDateKey(input.clienteDesde) : null;
  }

  return withTenant(base, tenantId, async (tx) => {
    const { count } = await tx.customer.updateMany({ where: { id: customerId }, data });
    if (count === 0) throw new CustomerError("El cliente no existe o no tienes acceso a él.");
    return { id: customerId };
  });
}

// ---------------------------------------------------------------------------
// Alta manual (registrar clientes antiguos; §6.4)
// ---------------------------------------------------------------------------

export interface ManualCustomerInput {
  nombre: string;
  apellido: string;
  celular: string; // E.164
  correo?: string | null;
  cumpleanosDia?: number | null;
  cumpleanosMes?: number | null;
  cumpleanosAno?: number | null;
  fidelizado?: boolean;
  clienteDesde?: string | null; // 'YYYY-MM-DD'
  aceptaDatos: boolean; // Ley 1581
  aceptaMarketing?: boolean;
}

export function createCustomer(
  base: PrismaClient,
  tenantId: string,
  input: ManualCustomerInput,
): Promise<{ id: string }> {
  const nombre = input.nombre.trim();
  const apellido = input.apellido.trim();
  const celular = input.celular.trim();
  if (!nombre) throw new CustomerError("El nombre es obligatorio.");
  if (!celular) throw new CustomerError("El celular es obligatorio.");
  if (!input.aceptaDatos) {
    throw new CustomerError("Se requiere autorizar el tratamiento de datos (Ley 1581).");
  }
  assertBirthday(input.cumpleanosDia, input.cumpleanosMes);

  return withTenant(base, tenantId, async (tx) => {
    const dup = await tx.customer.findFirst({ where: { celular }, select: { id: true } });
    if (dup) throw new CustomerError("Ya existe un cliente con ese celular.");
    const created = await tx.customer.create({
      data: {
        tenantId,
        nombre,
        apellido,
        celular,
        correo: input.correo?.trim() || null,
        cumpleanosDia: input.cumpleanosDia ?? null,
        cumpleanosMes: input.cumpleanosMes ?? null,
        cumpleanosAno: input.cumpleanosAno ?? null,
        fidelizado: input.fidelizado ?? false,
        clienteDesde: input.clienteDesde ? parseDateKey(input.clienteDesde) : null,
        aceptaDatos: input.aceptaDatos,
        aceptaMarketing: input.aceptaMarketing ?? false,
      },
      select: { id: true },
    });
    return created;
  });
}
