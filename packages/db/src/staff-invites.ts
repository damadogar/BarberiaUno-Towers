/**
 * Aprovisionamiento del personal (MT-SA.2).
 *
 * Dos caminos, decididos por el dueño del producto:
 *  - **ADMIN inicial**: el SUPERADMIN envía una INVITACIÓN POR CORREO. El token se guarda solo
 *    hasheado (SHA-256); el enlace lo lleva en claro una sola vez. El invitado fija su contraseña.
 *  - **Resto del personal** (asesor/barbero): el ADMIN los crea con una CONTRASEÑA TEMPORAL que
 *    genera el sistema (ver {@link newTempPassword}); el usuario debe cambiarla al primer ingreso
 *    (`User.mustChangePassword`).
 *
 * Estas funciones tocan `StaffInvite`/`User` con el cliente BASE a propósito: el alta la hace el
 * SUPERADMIN (plataforma) y el accept es anónimo (antes de haber sesión/tenant), así que no hay
 * contexto de tenant para `withTenant`. El token es la capacidad. La creación del usuario de
 * Better Auth (hash de contraseña) vive en apps/web, que sí tiene la instancia de `auth`.
 */
import { createHash, randomBytes, randomInt } from "node:crypto";

import type { StaffRole } from "@barberia/core";

import type { PrismaClient } from "../generated/client/index.js";

export class StaffInviteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StaffInviteError";
  }
}

/** Horas de validez del enlace de invitación (decisión: 72 h). */
export const INVITE_TTL_HOURS = 72;

/** Token de invitación de un solo uso, url-safe. Nunca se guarda en claro. */
export function newInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Hash determinista (SHA-256 hex) para guardar/buscar el token sin almacenarlo en claro. */
export function hashInviteToken(raw: string): string {
  return createHash("sha256").update(raw.trim()).digest("hex");
}

/** Vencimiento del token a partir de un instante (por defecto, ahora). */
export function inviteExpiry(from: Date = new Date()): Date {
  return new Date(from.getTime() + INVITE_TTL_HOURS * 3_600_000);
}

const TEMP_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
/**
 * Contraseña temporal fuerte para el personal (la genera el sistema; se muestra UNA vez al ADMIN).
 * 14 caracteres de un alfabeto sin ambiguos (0/O, 1/l/I) + un símbolo, para cumplir políticas y
 * ser legible al dictarla. No la ve el modelo: se devuelve al operador humano.
 */
export function newTempPassword(): string {
  let out = "";
  for (let i = 0; i < 14; i++) out += TEMP_ALPHABET[randomInt(TEMP_ALPHABET.length)];
  // Garantiza presencia de un símbolo y un dígito con posición aleatoria.
  const sym = "#$%&*?"[randomInt(6)];
  const pos = randomInt(out.length);
  return out.slice(0, pos) + sym + out.slice(pos);
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** ¿El correo ya pertenece a un usuario del personal (email es único global)? */
export async function isStaffEmailTaken(base: PrismaClient, email: string): Promise<boolean> {
  const u = await base.user.findFirst({ where: { email: normalizeEmail(email) }, select: { id: true } });
  return u !== null;
}

export interface CreateInviteInput {
  tenantId: string;
  email: string;
  name: string;
  /** Hoy solo se invita al ADMIN inicial por correo; otros roles usan contraseña temporal. */
  role: Extract<StaffRole, "ADMIN">;
}

export interface CreatedInvite {
  /** Token EN CLARO: úsalo para armar el enlace y envíalo por correo; no se vuelve a obtener. */
  rawToken: string;
  id: string;
  email: string;
  expiresAt: Date;
}

/**
 * Crea (o reemplaza) la invitación por correo de un usuario. Devuelve el token en claro UNA vez.
 * Reemplaza invitaciones previas no aceptadas del mismo correo+tenant (re-invitar).
 */
export async function createStaffInvite(
  base: PrismaClient,
  input: CreateInviteInput,
): Promise<CreatedInvite> {
  const email = normalizeEmail(input.email);
  const name = input.name.trim();
  if (!isValidEmail(email)) throw new StaffInviteError("El correo no es válido.");
  if (name.length < 2) throw new StaffInviteError("El nombre es obligatorio.");
  if (input.role !== "ADMIN") {
    throw new StaffInviteError("La invitación por correo es solo para el administrador.");
  }
  if (await isStaffEmailTaken(base, email)) {
    throw new StaffInviteError("Ya existe un usuario con ese correo.");
  }

  const rawToken = newInviteToken();
  const tokenHash = hashInviteToken(rawToken);
  const expiresAt = inviteExpiry();

  const created = await base.$transaction(async (tx) => {
    await tx.staffInvite.deleteMany({ where: { tenantId: input.tenantId, email, acceptedAt: null } });
    return tx.staffInvite.create({
      data: { tenantId: input.tenantId, email, name, role: input.role, tokenHash, expiresAt },
      select: { id: true, email: true, expiresAt: true },
    });
  });

  return { rawToken, id: created.id, email: created.email, expiresAt: created.expiresAt };
}

export interface ValidInvite {
  id: string;
  tenantId: string;
  tenantNombre: string;
  email: string;
  name: string;
  role: StaffRole;
  expiresAt: Date;
}

/** Busca una invitación válida (no aceptada, no vencida) por su token en claro. */
export async function findValidInvite(
  base: PrismaClient,
  rawToken: string,
): Promise<ValidInvite | null> {
  if (!rawToken || rawToken.length < 16) return null;
  const invite = await base.staffInvite.findUnique({
    where: { tokenHash: hashInviteToken(rawToken) },
    select: {
      id: true,
      tenantId: true,
      email: true,
      name: true,
      role: true,
      expiresAt: true,
      acceptedAt: true,
      tenant: { select: { nombre: true } },
    },
  });
  if (!invite || invite.acceptedAt !== null || invite.expiresAt.getTime() <= Date.now()) {
    return null;
  }
  return {
    id: invite.id,
    tenantId: invite.tenantId,
    tenantNombre: invite.tenant.nombre,
    email: invite.email,
    name: invite.name,
    role: invite.role,
    expiresAt: invite.expiresAt,
  };
}

/** Marca una invitación como aceptada (idempotente: solo si seguía pendiente). */
export async function markInviteAccepted(base: PrismaClient, id: string): Promise<void> {
  await base.staffInvite.updateMany({
    where: { id, acceptedAt: null },
    data: { acceptedAt: new Date() },
  });
}

export interface PendingInvite {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  expiresAt: Date;
  expirada: boolean;
}

/** Invitaciones aún no aceptadas de una barbería (para el panel SUPERADMIN). */
export async function listPendingInvites(
  base: PrismaClient,
  tenantId: string,
): Promise<PendingInvite[]> {
  const rows = await base.staffInvite.findMany({
    where: { tenantId, acceptedAt: null },
    select: { id: true, email: true, name: true, role: true, expiresAt: true },
    orderBy: { createdAt: "desc" },
  });
  const now = Date.now();
  return rows.map((r) => ({ ...r, expirada: r.expiresAt.getTime() <= now }));
}

/** Revoca (borra) una invitación pendiente de una barbería. */
export async function revokeInvite(base: PrismaClient, tenantId: string, id: string): Promise<void> {
  await base.staffInvite.deleteMany({ where: { id, tenantId, acceptedAt: null } });
}

export interface StaffUserRow {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  barberId: string | null;
  mustChangePassword: boolean;
  createdAt: Date;
}

/** Usuarios del personal de una barbería (para el panel del ADMIN). */
export async function listStaffUsers(base: PrismaClient, tenantId: string): Promise<StaffUserRow[]> {
  return base.user.findMany({
    where: { tenantId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      barberId: true,
      mustChangePassword: true,
      createdAt: true,
    },
    orderBy: [{ role: "asc" }, { name: "asc" }],
  });
}

/** Limpia la bandera de contraseña temporal tras un cambio exitoso. */
export async function clearMustChangePassword(base: PrismaClient, userId: string): Promise<void> {
  await base.user.update({ where: { id: userId }, data: { mustChangePassword: false } });
}
