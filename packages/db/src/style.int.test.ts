import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  analyzeAppointmentStyle,
  chooseStyle,
  createPrismaClient,
  createStyle,
  listStyles,
  setStyleActive,
  StyleError,
} from "./index";
import { withTenant } from "./tenant";
import type { PrismaClient } from "../generated/client/index.js";

// Pruebas de INTEGRACIÓN del asesor de estilo (§4.6): flujo análisis→elección, no persistir foto,
// consentimiento USO_FOTO, y aislamiento multi-tenant. Requieren Postgres (`pnpm dev:up`).
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../.env"), quiet: true });

const suffix = Date.now().toString();
const VISION_JSON =
  '{"formaRostro":"ovalado","tipoCabello":"ondulado","densidad":"media","barba":"poblada","entradas":"leves","frente":"media"}';

let base: PrismaClient;
let tenantA: string;
let tenantB: string;
let apptId = "";
let customerId = "";
let pompadourId = "";
let fadeId = "";

async function seedTenant(nombre: string, slug: string): Promise<string> {
  const t = await base.tenant.create({ data: { nombre, slug } });
  return t.id;
}

beforeAll(async () => {
  base = createPrismaClient();
  tenantA = await seedTenant("Estilo A", `estilo-a-${suffix}`);
  tenantB = await seedTenant("Estilo B", `estilo-b-${suffix}`);

  await withTenant(base, tenantA, async (tx) => {
    const barber = await tx.barber.create({ data: { tenantId: tenantA, nombre: "Barbero", comisionPct: "50" } });
    const service = await tx.service.create({
      data: { tenantId: tenantA, nombre: "Corte", duracionMin: 30, precio: "25000" },
    });
    const customer = await tx.customer.create({
      data: { tenantId: tenantA, nombre: "Cliente", apellido: "A", celular: `+57302${suffix.slice(-7)}` },
    });
    customerId = customer.id;
    const inicio = new Date(Date.now() + 86_400_000);
    const appt = await tx.appointment.create({
      data: {
        tenantId: tenantA,
        customerId: customer.id,
        barberId: barber.id,
        serviceId: service.id,
        inicio,
        fin: new Date(inicio.getTime() + 30 * 60_000),
        origen: "WHATSAPP",
      },
    });
    apptId = appt.id;
  });

  // Catálogo de A: Pompadour (rostro+cabello+barba), Fade (solo rostro), Crespo (no coincide).
  pompadourId = (
    await createStyle(base, tenantA, {
      nombre: "Pompadour",
      formasRostro: ["ovalado"],
      tiposCabello: ["ondulado"],
      incluyeBarba: true,
    })
  ).id;
  fadeId = (
    await createStyle(base, tenantA, { nombre: "Fade", formasRostro: ["ovalado"], tiposCabello: ["liso"] })
  ).id;
  await createStyle(base, tenantA, { nombre: "Crespo", formasRostro: ["diamante"], tiposCabello: ["crespo"] });
});

afterAll(async () => {
  if (base) {
    await base.tenant.deleteMany({ where: { id: { in: [tenantA, tenantB] } } });
    await base.$disconnect();
  }
});

describe("catálogo de estilos", () => {
  it("valida las etiquetas contra los valores permitidos", async () => {
    await expect(createStyle(base, tenantA, { nombre: "Malo", formasRostro: ["triangulo"] })).rejects.toBeInstanceOf(
      StyleError,
    );
  });

  it("lista activos primero", async () => {
    await setStyleActive(base, tenantA, fadeId, false);
    const rows = await listStyles(base, tenantA);
    expect(rows[rows.length - 1]?.nombre).toBe("Fade"); // inactivo al final
    await setStyleActive(base, tenantA, fadeId, true);
  });
});

describe("análisis y elección", () => {
  it("analiza, elige 3 opciones por puntaje y NO guarda la foto", async () => {
    const r = await analyzeAppointmentStyle(
      base,
      tenantA,
      { appointmentId: apptId, versionPolitica: "v1" },
      async () => VISION_JSON,
    );
    expect(r.opciones.map((o) => o.nombre)).toEqual(["Pompadour", "Fade"]);
    expect(r.opciones[0]?.incluyeBarba).toBe(true);

    // Se guardó el JSON del análisis, nunca una foto.
    const saved = await base.styleAnalysis.findUnique({ where: { appointmentId: apptId } });
    expect(saved).not.toBeNull();
    expect(JSON.stringify(saved)).not.toContain("base64");
    const resultado = saved?.resultado as { formaRostro?: string };
    expect(resultado.formaRostro).toBe("ovalado");

    // Se registró el consentimiento de uso de foto.
    const consent = await base.consent.findFirst({
      where: { tenantId: tenantA, customerId, tipo: "USO_FOTO" },
    });
    expect(consent).not.toBeNull();
  });

  it("fija el estilo elegido en el análisis y en la cita", async () => {
    const analysis = await base.styleAnalysis.findUnique({ where: { appointmentId: apptId } });
    const r = await chooseStyle(base, tenantA, { analysisId: analysis!.id, styleId: fadeId });
    expect(r.appointmentId).toBe(apptId);

    const appt = await base.appointment.findUnique({ where: { id: apptId } });
    expect(appt?.estiloElegidoId).toBe(fadeId);
    const refreshed = await base.styleAnalysis.findUnique({ where: { appointmentId: apptId } });
    expect(refreshed?.elegidoId).toBe(fadeId);
  });

  it("rechaza una clasificación ilegible", async () => {
    await expect(
      analyzeAppointmentStyle(base, tenantA, { appointmentId: apptId, versionPolitica: "v1" }, async () => "no json"),
    ).rejects.toBeInstanceOf(StyleError);
  });
});

describe("aislamiento multi-tenant", () => {
  it("otro tenant no puede analizar la cita ajena ni elegir en su análisis", async () => {
    await expect(
      analyzeAppointmentStyle(base, tenantB, { appointmentId: apptId, versionPolitica: "v1" }, async () => VISION_JSON),
    ).rejects.toBeInstanceOf(StyleError);

    const analysis = await base.styleAnalysis.findUnique({ where: { appointmentId: apptId } });
    await expect(chooseStyle(base, tenantB, { analysisId: analysis!.id, styleId: pompadourId })).rejects.toBeInstanceOf(
      StyleError,
    );
  });
});
