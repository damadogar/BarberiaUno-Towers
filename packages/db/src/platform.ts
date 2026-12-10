/**
 * Gestión de PLATAFORMA (§2) para el SUPERADMIN, dueño de la red: alta y configuración de barberías
 * (tenants), plan y estado de suscripción, y **activación granular de módulos por barbería**
 * (overrides de `tenant_features` sobre el plan).
 *
 * Todo corre con el cliente BASE (contexto de plataforma, no scoped): `Tenant`/`TenantFeature`/
 * `Subscription` se administran aquí. No usar `createTenantClient` para esto. Las acciones del panel
 * deben exigir rol SUPERADMIN antes de llamar a estas funciones.
 */
import {
  FEATURES,
  PLAN_FEATURES,
  isFeature,
  resolveFeatures,
  type Feature,
  type PlanId,
  type SubscriptionStatusId,
} from "@barberia/core";

import type { PrismaClient } from "../generated/client/index.js";

export class PlatformError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlatformError";
  }
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface TenantListRow {
  id: string;
  nombre: string;
  slug: string;
  plan: PlanId;
  estadoSuscripcion: SubscriptionStatusId;
  barberos: number;
  clientes: number;
  createdAt: string;
}

export async function listTenants(base: PrismaClient): Promise<TenantListRow[]> {
  const rows = await base.tenant.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      nombre: true,
      slug: true,
      plan: true,
      createdAt: true,
      subscription: { select: { plan: true, estado: true } },
      _count: { select: { barbers: true, customers: true } },
    },
  });
  return rows.map((t) => ({
    id: t.id,
    nombre: t.nombre,
    slug: t.slug,
    plan: (t.subscription?.plan ?? t.plan) as PlanId,
    estadoSuscripcion: (t.subscription?.estado ?? "ACTIVA") as SubscriptionStatusId,
    barberos: t._count.barbers,
    clientes: t._count.customers,
    createdAt: t.createdAt.toISOString(),
  }));
}

export interface TenantFeatureState {
  feature: Feature;
  /** Incluido por defecto en el plan actual. */
  incluidoEnPlan: boolean;
  /** Override por barbería: true/false si existe, null si no hay override (sigue el plan). */
  override: boolean | null;
  /** Estado efectivo (plan + override + suspensión). */
  efectivo: boolean;
}

export interface TenantDetail {
  id: string;
  nombre: string;
  slug: string;
  dominio: string | null;
  zonaHoraria: string;
  activo: boolean;
  plan: PlanId;
  suscripcion: {
    estado: SubscriptionStatusId;
    valorMensual: number;
    diaCorte: number;
    ultimoPago: string | null;
  } | null;
  features: TenantFeatureState[];
}

export async function getTenantDetail(
  base: PrismaClient,
  tenantId: string,
): Promise<TenantDetail | null> {
  const t = await base.tenant.findUnique({
    where: { id: tenantId },
    select: {
      id: true,
      nombre: true,
      slug: true,
      dominio: true,
      zonaHoraria: true,
      activo: true,
      plan: true,
      subscription: {
        select: { plan: true, estado: true, valorMensual: true, diaCorte: true, ultimoPago: true },
      },
      features: { select: { feature: true, activo: true } },
    },
  });
  if (!t) return null;

  const plan = (t.subscription?.plan ?? t.plan) as PlanId;
  const status = (t.subscription?.estado ?? "ACTIVA") as SubscriptionStatusId;

  const overrides: Record<string, boolean> = {};
  for (const f of t.features) overrides[f.feature] = f.activo;
  const efectivas = resolveFeatures({ plan, status, overrides });
  const delPlan = new Set<Feature>(PLAN_FEATURES[plan] ?? []);

  const features: TenantFeatureState[] = Object.values(FEATURES).map((feature) => ({
    feature,
    incluidoEnPlan: delPlan.has(feature),
    override: feature in overrides ? overrides[feature]! : null,
    efectivo: efectivas.has(feature),
  }));

  return {
    id: t.id,
    nombre: t.nombre,
    slug: t.slug,
    dominio: t.dominio,
    zonaHoraria: t.zonaHoraria,
    activo: t.activo,
    plan,
    suscripcion: t.subscription
      ? {
          estado: t.subscription.estado as SubscriptionStatusId,
          valorMensual: Number(t.subscription.valorMensual),
          diaCorte: t.subscription.diaCorte,
          ultimoPago: t.subscription.ultimoPago?.toISOString() ?? null,
        }
      : null,
    features,
  };
}

export interface CreateTenantInput {
  nombre: string;
  slug: string;
  plan: PlanId;
  valorMensual: number;
  diaCorte: number;
  zonaHoraria?: string;
}

export async function createTenant(base: PrismaClient, input: CreateTenantInput): Promise<string> {
  const nombre = input.nombre.trim();
  const slug = input.slug.trim().toLowerCase();
  if (nombre.length < 2) throw new PlatformError("El nombre de la barbería es obligatorio.");
  if (!SLUG.test(slug)) {
    throw new PlatformError(
      "El identificador (slug) debe ser minúsculas, números y guiones, p. ej. barberia-centro.",
    );
  }
  if (input.diaCorte < 1 || input.diaCorte > 28) {
    throw new PlatformError("El día de corte debe estar entre 1 y 28.");
  }
  if (input.valorMensual < 0) throw new PlatformError("El valor mensual no puede ser negativo.");

  const existe = await base.tenant.findUnique({ where: { slug }, select: { id: true } });
  if (existe) throw new PlatformError(`Ya existe una barbería con el identificador "${slug}".`);

  return base.$transaction(async (tx) => {
    const tenant = await tx.tenant.create({
      data: {
        nombre,
        slug,
        plan: input.plan,
        ...(input.zonaHoraria ? { zonaHoraria: input.zonaHoraria } : {}),
      },
      select: { id: true },
    });
    await tx.subscription.create({
      data: {
        tenantId: tenant.id,
        plan: input.plan,
        valorMensual: input.valorMensual,
        diaCorte: input.diaCorte,
        estado: "ACTIVA",
      },
    });
    return tenant.id;
  });
}

export async function updateTenantBasics(
  base: PrismaClient,
  tenantId: string,
  input: { nombre: string; zonaHoraria: string; dominio: string | null },
): Promise<void> {
  const nombre = input.nombre.trim();
  if (nombre.length < 2) throw new PlatformError("El nombre de la barbería es obligatorio.");
  const dominio = input.dominio?.trim() ? input.dominio.trim().toLowerCase() : null;
  await base.tenant.update({
    where: { id: tenantId },
    data: { nombre, zonaHoraria: input.zonaHoraria.trim() || "America/Bogota", dominio },
  });
}

/**
 * Corte duro de plataforma (MT-1): activa o desactiva una barbería. `activo = false` deja el sitio
 * público y la API de reservas como "no encontrada" (404 / notFound), conservando todos los datos.
 * No depende de la suscripción; es la palanca del SUPERADMIN para apagar por completo una barbería.
 */
export async function setTenantActivo(
  base: PrismaClient,
  tenantId: string,
  activo: boolean,
): Promise<void> {
  await base.tenant.update({ where: { id: tenantId }, data: { activo } });
}

export async function updateTenantSubscription(
  base: PrismaClient,
  tenantId: string,
  input: {
    plan: PlanId;
    estado: SubscriptionStatusId;
    valorMensual: number;
    diaCorte: number;
  },
): Promise<void> {
  if (input.diaCorte < 1 || input.diaCorte > 28) {
    throw new PlatformError("El día de corte debe estar entre 1 y 28.");
  }
  if (input.valorMensual < 0) throw new PlatformError("El valor mensual no puede ser negativo.");

  await base.$transaction(async (tx) => {
    // El plan vive en la suscripción; mantenemos Tenant.plan en sincronía como respaldo.
    await tx.tenant.update({ where: { id: tenantId }, data: { plan: input.plan } });
    await tx.subscription.upsert({
      where: { tenantId },
      create: {
        tenantId,
        plan: input.plan,
        estado: input.estado,
        valorMensual: input.valorMensual,
        diaCorte: input.diaCorte,
      },
      update: {
        plan: input.plan,
        estado: input.estado,
        valorMensual: input.valorMensual,
        diaCorte: input.diaCorte,
      },
    });
  });
}

/**
 * Activa/desactiva un módulo para una barbería (override granular). `value`:
 * - `true`/`false`: fija el override (gana sobre el plan).
 * - `null`: quita el override (el módulo vuelve a seguir lo que diga el plan).
 */
export async function setTenantFeatureOverride(
  base: PrismaClient,
  tenantId: string,
  feature: string,
  value: boolean | null,
): Promise<void> {
  if (!isFeature(feature)) throw new PlatformError(`Módulo desconocido: "${feature}".`);
  if (value === null) {
    await base.tenantFeature.deleteMany({ where: { tenantId, feature } });
    return;
  }
  await base.tenantFeature.upsert({
    where: { tenantId_feature: { tenantId, feature } },
    create: { tenantId, feature, activo: value },
    update: { activo: value },
  });
}
