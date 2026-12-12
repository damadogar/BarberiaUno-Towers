"use client";

import type { BusinessReports } from "@barberia/db";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui";

const cop = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});
const money = (n: number) => cop.format(n);

const ORIGEN_LABEL: Record<string, string> = {
  WHATSAPP: "WhatsApp",
  WEB: "Web",
  ASESOR: "Asesor",
  SIN_CITA: "Sin cita",
};
const MEDIO_LABEL: Record<string, string> = {
  EFECTIVO: "Efectivo",
  TARJETA: "Tarjeta",
  TRANSFERENCIA: "Transferencia",
  OTRO: "Otro",
  SIN_DATO: "Sin dato",
};

export function ReportesPanel({
  reports,
  barbers,
  selectedBarber,
  canMoney,
  canFilterBarber,
}: {
  reports: BusinessReports;
  barbers: { id: string; nombre: string }[];
  selectedBarber?: string;
  canMoney: boolean;
  canFilterBarber: boolean;
}) {
  const router = useRouter();
  const [desde, setDesde] = useState(reports.rango.desdeKey);
  const [hasta, setHasta] = useState(reports.rango.hastaKey);
  const [barbero, setBarbero] = useState(selectedBarber ?? "");

  function aplicar() {
    const q = new URLSearchParams({ desde, hasta });
    if (canFilterBarber && barbero) q.set("barbero", barbero);
    router.push(`/panel/reportes?${q.toString()}`);
  }

  function exportHref(formato: "xlsx" | "pdf") {
    const q = new URLSearchParams({ formato, desde, hasta });
    if (canFilterBarber && barbero) q.set("barbero", barbero);
    return `/panel/reportes/export?${q.toString()}`;
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="staff-title" style={{ margin: 0 }}>
        Reportes
      </h1>

      {/* Filtros */}
      <div className="staff-card">
        <div className="staff-card__body flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1">
            <span className="staff-label">Desde</span>
            <input type="date" className="staff-input" value={desde} max={hasta} onChange={(e) => setDesde(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="staff-label">Hasta</span>
            <input type="date" className="staff-input" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} />
          </label>
          {canFilterBarber && (
            <label className="flex flex-col gap-1">
              <span className="staff-label">Barbero</span>
              <select
                className="staff-input"
                value={barbero}
                onChange={(e) => setBarbero(e.target.value)}
                style={{ minWidth: 180 }}
              >
                <option value="">Todos</option>
                {barbers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nombre}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Button onClick={aplicar}>Aplicar</Button>
          <div className="flex items-center gap-2" style={{ marginLeft: "auto" }}>
            <a className="staff-switch" href={exportHref("xlsx")}>
              Exportar Excel
            </a>
            <a className="staff-switch" href={exportHref("pdf")}>
              Exportar PDF
            </a>
          </div>
        </div>
      </div>

      {/* Ingresos (solo admin) */}
      {canMoney && (
        <Section titulo="Ingresos">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Metric label="Total cobrado" value={money(reports.ingresos.total)} />
            <Metric label="Propinas" value={money(reports.ingresos.propinas)} />
            <Metric label="Valor de lista regalado" value={money(reports.ingresos.gratisValorLista)} hint="cortes gratis" />
          </div>
          <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <MiniTable
              head={["Medio de pago", "Servicios", "Total"]}
              rows={reports.ingresos.porMedio.map((m) => [MEDIO_LABEL[m.medio] ?? m.medio, String(m.cantidad), money(m.total)])}
              empty="Sin cobros en el rango."
            />
            <MiniTable
              head={["Servicio", "Cantidad", "Total"]}
              rows={reports.ingresos.porServicio.map((s) => [s.servicio, String(s.cantidad), money(s.total)])}
              empty="Sin cobros en el rango."
            />
          </div>
        </Section>
      )}

      {/* Comisiones (admin todas; barbero la suya) */}
      {canMoney && (
        <Section titulo="Comisiones">
          <MiniTable
            head={["Barbero", "Servicios", "Cobrado", "Gana barbero", "Gana barbería"]}
            rows={reports.comisiones.filas.map((c) => [
              c.barbero,
              String(c.servicios),
              money(c.valorCobrado),
              money(c.gananciaBarbero),
              money(c.gananciaBarberia),
            ])}
            foot={[
              "Total",
              String(reports.produccion.total),
              money(reports.comisiones.totalCobrado),
              money(reports.comisiones.totalBarbero),
              money(reports.comisiones.totalBarberia),
            ]}
            empty="Sin servicios cerrados en el rango."
          />
        </Section>
      )}

      {/* Producción (todos los roles) */}
      <Section titulo="Producción">
        <MiniTable
          head={["Barbero", "Servicios atendidos"]}
          rows={reports.produccion.filas.map((p) => [p.barbero, String(p.servicios)])}
          foot={["Total", String(reports.produccion.total)]}
          empty="Sin servicios atendidos en el rango."
        />
      </Section>

      {/* Clientes */}
      <Section titulo="Clientes">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Metric label="Nuevos" value={String(reports.clientes.nuevos)} />
          <Metric label="Recurrentes" value={String(reports.clientes.recurrentes)} />
          <Metric label="Inasistencias" value={String(reports.clientes.inasistencias)} />
        </div>
        <div className="mt-4">
          <MiniTable
            head={["Origen de la reserva", "Citas"]}
            rows={reports.clientes.porOrigen.map((o) => [ORIGEN_LABEL[o.origen] ?? o.origen, String(o.cantidad)])}
            empty="Sin citas en el rango."
          />
        </div>
      </Section>

      {/* Calidad (solo admin) */}
      {canMoney && (
        <Section titulo="Calidad">
          <MiniTable
            head={["Barbero", "Reseñas", "Promedio", "Barbero", "Servicio", "Herramientas", "Higiene"]}
            rows={reports.calidad.filas.map((c) => [
              c.barbero,
              String(c.resenas),
              c.promedio.toFixed(2),
              c.barberoCat.toFixed(2),
              c.servicioCat.toFixed(2),
              c.herramientasCat.toFixed(2),
              c.higieneCat.toFixed(2),
            ])}
            empty="Sin reseñas en el rango."
          />
        </Section>
      )}

      {/* Ranking (§6.3) */}
      <Section titulo="Ranking del periodo" hint="Por servicios atendidos; desempata la calificación y menos inasistencias.">
        <MiniTable
          head={["#", "Barbero", "Servicios", "Calificación", "Inasist. de sus clientes"]}
          rows={reports.ranking.map((r, i) => [
            String(i + 1),
            r.barbero,
            String(r.servicios),
            r.calificacion != null ? r.calificacion.toFixed(2) : "—",
            String(r.inasistenciasClientes),
          ])}
          empty="Sin datos para el ranking en el rango."
        />
      </Section>

      <p className="staff-muted" style={{ fontSize: 12 }}>
        La exportación a PDF y Excel se habilita cuando se conecte el módulo de integraciones.
      </p>
    </div>
  );
}

function Section({ titulo, hint, children }: { titulo: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="staff-card">
      <div className="staff-card__head">
        <h2 className="staff-card__title">{titulo}</h2>
        {hint && <span className="staff-muted">{hint}</span>}
      </div>
      <div className="staff-card__body">{children}</div>
    </div>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="staff-stat">
      <div className="staff-stat__label">{label}</div>
      <div className="staff-stat__value">{value}</div>
      {hint && <div className="staff-stat__hint">{hint}</div>}
    </div>
  );
}

function MiniTable({
  head,
  rows,
  foot,
  empty,
}: {
  head: string[];
  rows: string[][];
  foot?: string[];
  empty: string;
}) {
  if (rows.length === 0) return <p className="staff-empty">{empty}</p>;
  return (
    <table className="staff-table">
      <thead>
        <tr>
          {head.map((h, i) => (
            <th key={h} className={i === 0 ? "" : "num"}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri}>
            {r.map((cell, ci) => (
              <td key={ci} className={ci === 0 ? "" : "num"}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      {foot && (
        <tfoot>
          <tr>
            {foot.map((cell, ci) => (
              <td key={ci} className={ci === 0 ? "" : "num"}>
                {cell}
              </td>
            ))}
          </tr>
        </tfoot>
      )}
    </table>
  );
}
