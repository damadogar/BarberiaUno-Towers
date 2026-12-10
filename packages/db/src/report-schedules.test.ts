import { describe, expect, it } from "vitest";

import {
  buildScheduledReport,
  periodForFrequency,
  shouldRunToday,
} from "./report-schedules";
import type { Dashboard, Indicator } from "./stats";

const TZ = "America/Bogota";
const ind = (valor: number, deltaPct: number | null): Indicator => ({
  valor,
  anterior: null,
  deltaPct,
});

function makeDashboard(over: Partial<Dashboard["indicadores"]> = {}): Dashboard {
  return {
    rango: { desdeKey: "2026-11-01", hastaKey: "2026-11-30", compara: true },
    indicadores: {
      servicios: ind(120, 12),
      ingresos: ind(3_000_000, 10),
      ticketPromedio: ind(25_000, 0),
      clientesNuevos: ind(18, 20),
      clientesRecurrentes: ind(60, -4),
      tasaInasistencia: ind(8, -2),
      calificacion: ind(4.6, 1),
      ...over,
    },
    series: { serviciosPorDia: [], ingresosPorDia: [] },
    barras: {
      porBarbero: [
        { etiqueta: "Andrés Soto", valor: 40 },
        { etiqueta: "Diego Luna", valor: 25 },
      ],
      porServicio: [],
      porOrigen: [],
    },
    tablas: { porBarbero: [], porServicio: [], topClientes: [] },
  };
}

describe("shouldRunToday", () => {
  it("la diaria corre siempre", () => {
    expect(shouldRunToday("DIARIA", new Date("2026-12-08T12:00:00Z"), TZ)).toBe(true);
  });
  it("la semanal corre solo el lunes (en la zona del tenant)", () => {
    // 2026-12-07 es lunes; 2026-12-08 es martes (a mediodía UTC siguen siéndolo en Bogotá).
    expect(shouldRunToday("SEMANAL", new Date("2026-12-07T12:00:00Z"), TZ)).toBe(true);
    expect(shouldRunToday("SEMANAL", new Date("2026-12-08T12:00:00Z"), TZ)).toBe(false);
  });
  it("la mensual corre solo el día 1", () => {
    expect(shouldRunToday("MENSUAL", new Date("2026-12-01T12:00:00Z"), TZ)).toBe(true);
    expect(shouldRunToday("MENSUAL", new Date("2026-12-02T12:00:00Z"), TZ)).toBe(false);
  });
});

describe("periodForFrequency", () => {
  it("diaria = ayer", () => {
    const p = periodForFrequency("DIARIA", new Date("2026-12-07T12:00:00Z"), TZ);
    expect(p.desdeKey).toBe("2026-12-06");
    expect(p.hastaKey).toBe("2026-12-06");
  });
  it("semanal = la semana anterior (lun–dom)", () => {
    const p = periodForFrequency("SEMANAL", new Date("2026-12-07T12:00:00Z"), TZ);
    expect(p.desdeKey).toBe("2026-11-30");
    expect(p.hastaKey).toBe("2026-12-06");
  });
  it("mensual = el mes calendario anterior", () => {
    const p = periodForFrequency("MENSUAL", new Date("2026-12-01T12:00:00Z"), TZ);
    expect(p.desdeKey).toBe("2026-11-01");
    expect(p.hastaKey).toBe("2026-11-30");
    expect(p.label).toContain("noviembre");
  });
});

describe("buildScheduledReport", () => {
  it("servicios totales incluye el conteo y la variación, sin dinero", () => {
    const r = buildScheduledReport({
      reporte: "SERVICIOS_TOTALES",
      dashboard: makeDashboard(),
      periodLabel: "noviembre de 2026",
      barberiaNombre: "BarberDemo",
    });
    expect(r.subject).toContain("BarberDemo");
    expect(r.text).toContain("120");
    expect(r.text).toContain("12%");
    expect(r.text).not.toContain("$");
    expect(r.text).not.toMatch(/ingreso|comisi/i);
  });

  it("servicios por barbero lista a cada barbero", () => {
    const r = buildScheduledReport({
      reporte: "SERVICIOS_POR_BARBERO",
      dashboard: makeDashboard(),
      periodLabel: "ayer",
      barberiaNombre: "BarberDemo",
    });
    expect(r.text).toContain("Andrés Soto: 40");
    expect(r.text).toContain("Diego Luna: 25");
    expect(r.text).not.toContain("$");
  });

  it("crecimiento mensual reporta clientes e inasistencia sin dinero", () => {
    const r = buildScheduledReport({
      reporte: "CRECIMIENTO_MENSUAL",
      dashboard: makeDashboard(),
      periodLabel: "noviembre de 2026",
      barberiaNombre: "BarberDemo",
    });
    expect(r.text).toMatch(/Clientes nuevos: 18/);
    expect(r.text).toMatch(/Inasistencia: 8%/);
    expect(r.text).toContain("4.6");
    expect(r.text).not.toContain("$");
    expect(r.text).not.toMatch(/ingreso|ticket/i);
  });
});
