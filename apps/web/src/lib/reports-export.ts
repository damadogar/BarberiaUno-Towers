import "server-only";

import type { BusinessReports } from "@barberia/db";
import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export interface ReportExportMeta {
  barberiaNombre: string;
  /** Incluir columnas de dinero (ingresos, comisiones). Falso para asesor/barbero. */
  canMoney: boolean;
  /** Nombre del barbero si el reporte está filtrado a uno. */
  barberoNombre?: string | null;
}

const pesos = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});
const money = (n: number): string => pesos.format(n);

const MEDIO_LABEL: Record<string, string> = {
  EFECTIVO: "Efectivo",
  TARJETA: "Tarjeta",
  TRANSFERENCIA: "Transferencia",
  OTRO: "Otro",
  SIN_DATO: "Sin dato",
};
const ORIGEN_LABEL: Record<string, string> = {
  WEB: "Web",
  WHATSAPP: "WhatsApp",
  MANUAL: "Manual",
  WALK_IN: "Sin cita",
};

// --- Excel (.xlsx) ---------------------------------------------------------------------------

export async function buildReportsXlsx(
  r: BusinessReports,
  meta: ReportExportMeta,
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "BarberIA";
  wb.created = new Date();

  const head = (ws: ExcelJS.Worksheet, cols: string[]) => {
    const row = ws.addRow(cols);
    row.font = { bold: true };
  };

  // Resumen
  const resumen = wb.addWorksheet("Resumen");
  resumen.addRow([meta.barberiaNombre]).font = { bold: true, size: 14 };
  resumen.addRow([`Rango: ${r.rango.desdeKey} a ${r.rango.hastaKey}`]);
  if (meta.barberoNombre) resumen.addRow([`Barbero: ${meta.barberoNombre}`]);
  resumen.addRow([]);
  head(resumen, ["Indicador", "Valor"]);
  resumen.addRow(["Servicios atendidos", r.produccion.total]);
  if (meta.canMoney) {
    resumen.addRow(["Ingresos", money(r.ingresos.total)]);
    resumen.addRow(["Propinas", money(r.ingresos.propinas)]);
    resumen.addRow(["Valor de cortes gratis (lista)", money(r.ingresos.gratisValorLista)]);
  }
  resumen.addRow(["Clientes nuevos", r.clientes.nuevos]);
  resumen.addRow(["Clientes recurrentes", r.clientes.recurrentes]);
  resumen.addRow(["Inasistencias", r.clientes.inasistencias]);
  resumen.addRow(["Reseñas", r.calidad.totalResenas]);
  resumen.getColumn(1).width = 32;
  resumen.getColumn(2).width = 20;

  if (meta.canMoney) {
    const ingresos = wb.addWorksheet("Ingresos");
    head(ingresos, ["Medio de pago", "Monto", "Cantidad"]);
    for (const m of r.ingresos.porMedio) {
      ingresos.addRow([MEDIO_LABEL[m.medio] ?? m.medio, money(m.total), m.cantidad]);
    }
    ingresos.addRow([]);
    head(ingresos, ["Servicio", "Monto", "Cantidad"]);
    for (const s of r.ingresos.porServicio) {
      ingresos.addRow([s.servicio, money(s.total), s.cantidad]);
    }
    ingresos.getColumn(1).width = 28;
    ingresos.getColumn(2).width = 18;

    const com = wb.addWorksheet("Comisiones");
    head(com, ["Barbero", "Servicios", "Cobrado", "Gana barbero", "Gana barbería"]);
    for (const c of r.comisiones.filas) {
      com.addRow([c.barbero, c.servicios, money(c.valorCobrado), money(c.gananciaBarbero), money(c.gananciaBarberia)]);
    }
    com.addRow([
      "TOTAL",
      "",
      money(r.comisiones.totalCobrado),
      money(r.comisiones.totalBarbero),
      money(r.comisiones.totalBarberia),
    ]).font = { bold: true };
    com.getColumn(1).width = 24;
    [2, 3, 4, 5].forEach((i) => (com.getColumn(i).width = 16));
  }

  const prod = wb.addWorksheet("Producción");
  head(prod, ["Barbero", "Servicios"]);
  for (const p of r.produccion.filas) prod.addRow([p.barbero, p.servicios]);
  prod.getColumn(1).width = 24;

  const cli = wb.addWorksheet("Clientes");
  head(cli, ["Indicador", "Valor"]);
  cli.addRow(["Nuevos", r.clientes.nuevos]);
  cli.addRow(["Recurrentes", r.clientes.recurrentes]);
  cli.addRow(["Inasistencias", r.clientes.inasistencias]);
  cli.addRow([]);
  head(cli, ["Origen", "Cantidad"]);
  for (const o of r.clientes.porOrigen) cli.addRow([ORIGEN_LABEL[o.origen] ?? o.origen, o.cantidad]);
  cli.getColumn(1).width = 24;

  const cal = wb.addWorksheet("Calidad");
  head(cal, ["Barbero", "Reseñas", "Promedio", "Barbero", "Servicio", "Herramientas", "Higiene"]);
  for (const c of r.calidad.filas) {
    cal.addRow([c.barbero, c.resenas, c.promedio, c.barberoCat, c.servicioCat, c.herramientasCat, c.higieneCat]);
  }
  cal.getColumn(1).width = 24;

  const rank = wb.addWorksheet("Ranking");
  head(rank, ["#", "Barbero", "Servicios", "Calificación", "Inasist. clientes"]);
  r.ranking.forEach((row, i) => {
    rank.addRow([i + 1, row.barbero, row.servicios, row.calificacion ?? "—", row.inasistenciasClientes]);
  });
  rank.getColumn(2).width = 24;

  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}

// --- PDF -------------------------------------------------------------------------------------

export async function buildReportsPdf(
  r: BusinessReports,
  meta: ReportExportMeta,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const A4 = { w: 595, h: 842 };
  const margin = 48;
  const ink = rgb(0.1, 0.1, 0.12);
  const muted = rgb(0.4, 0.4, 0.45);

  let page = doc.addPage([A4.w, A4.h]);
  let y = A4.h - margin;

  const ensure = (need: number) => {
    if (y - need < margin) {
      page = doc.addPage([A4.w, A4.h]);
      y = A4.h - margin;
    }
  };
  const text = (
    s: string,
    opts: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; x?: number } = {},
  ) => {
    const size = opts.size ?? 10;
    ensure(size + 6);
    page.drawText(s, {
      x: opts.x ?? margin,
      y,
      size,
      font: opts.bold ? bold : font,
      color: opts.color ?? ink,
    });
    y -= size + 6;
  };
  const gap = (n = 8) => {
    y -= n;
  };
  // Fila tabular con columnas en posiciones x fijas.
  const rowCols = (cells: string[], xs: number[], isBold = false) => {
    const size = 9;
    ensure(size + 5);
    cells.forEach((c, i) => {
      page.drawText(c, { x: margin + (xs[i] ?? 0), y, size, font: isBold ? bold : font, color: ink });
    });
    y -= size + 5;
  };

  text(meta.barberiaNombre, { size: 18, bold: true });
  text(`Reporte ${r.rango.desdeKey} a ${r.rango.hastaKey}`, { size: 10, color: muted });
  if (meta.barberoNombre) text(`Barbero: ${meta.barberoNombre}`, { size: 10, color: muted });
  gap();

  text("Resumen", { size: 13, bold: true });
  text(`Servicios atendidos: ${r.produccion.total}`);
  if (meta.canMoney) {
    text(`Ingresos: ${money(r.ingresos.total)}    Propinas: ${money(r.ingresos.propinas)}`);
    text(`Cortes gratis (valor lista): ${money(r.ingresos.gratisValorLista)}`);
  }
  text(
    `Clientes nuevos: ${r.clientes.nuevos}    Recurrentes: ${r.clientes.recurrentes}    Inasistencias: ${r.clientes.inasistencias}`,
  );
  text(`Reseñas: ${r.calidad.totalResenas}`);
  gap();

  if (meta.canMoney) {
    text("Comisiones", { size: 13, bold: true });
    const xs = [0, 150, 220, 320, 420];
    rowCols(["Barbero", "Serv.", "Cobrado", "Gana barb.", "Gana barbería"], xs, true);
    for (const c of r.comisiones.filas) {
      rowCols(
        [trunc(c.barbero, 24), String(c.servicios), money(c.valorCobrado), money(c.gananciaBarbero), money(c.gananciaBarberia)],
        xs,
      );
    }
    rowCols(
      ["TOTAL", "", money(r.comisiones.totalCobrado), money(r.comisiones.totalBarbero), money(r.comisiones.totalBarberia)],
      xs,
      true,
    );
    gap();
  }

  text("Producción", { size: 13, bold: true });
  for (const p of r.produccion.filas) rowCols([trunc(p.barbero, 34), `${p.servicios} servicios`], [0, 300]);
  gap();

  text("Calidad", { size: 13, bold: true });
  rowCols(["Barbero", "Reseñas", "Promedio"], [0, 220, 320], true);
  for (const c of r.calidad.filas) {
    rowCols([trunc(c.barbero, 30), String(c.resenas), c.promedio.toFixed(2)], [0, 220, 320]);
  }
  gap();

  text("Ranking", { size: 13, bold: true });
  rowCols(["#", "Barbero", "Servicios", "Calificación"], [0, 30, 260, 360], true);
  r.ranking.forEach((row, i) => {
    rowCols(
      [String(i + 1), trunc(row.barbero, 28), String(row.servicios), row.calificacion?.toFixed(2) ?? "—"],
      [0, 30, 260, 360],
    );
  });

  const bytes = await doc.save();
  return bytes;
}

function trunc(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}
