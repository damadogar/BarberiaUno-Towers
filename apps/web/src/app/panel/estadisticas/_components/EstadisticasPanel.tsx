"use client";

import type { Dashboard, Indicator } from "@barberia/db";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui";

import { BarrasH, Tendencia } from "./charts";

const cop = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const money = (n: number) => cop.format(n);
const num = (n: number) => new Intl.NumberFormat("es-CO").format(n);

function addDays(key: string, days: number): string {
  const d = new Date(`${key}T00:00:00.000Z`);
  return new Date(d.getTime() + days * 86_400_000).toISOString().slice(0, 10);
}
function quarterStart(key: string): string {
  const [y, m] = key.split("-").map(Number);
  const qm = Math.floor((m! - 1) / 3) * 3 + 1;
  return `${y}-${String(qm).padStart(2, "0")}-01`;
}

export function EstadisticasPanel({
  dashboard,
  barbers,
  selectedBarber,
  hoy,
  compare,
  canMoney,
  canFilterBarber,
  tz,
}: {
  dashboard: Dashboard;
  barbers: { id: string; nombre: string }[];
  selectedBarber?: string;
  hoy: string;
  compare: boolean;
  canMoney: boolean;
  canFilterBarber: boolean;
  tz: string;
}) {
  const router = useRouter();
  const [desde, setDesde] = useState(dashboard.rango.desdeKey);
  const [hasta, setHasta] = useState(dashboard.rango.hastaKey);
  const [barbero, setBarbero] = useState(selectedBarber ?? "");
  const [comparar, setComparar] = useState(compare);

  function aplicar(d = desde, h = hasta, b = barbero, cmp = comparar) {
    const q = new URLSearchParams({ desde: d, hasta: h });
    if (canFilterBarber && b) q.set("barbero", b);
    if (!cmp) q.set("comparar", "0");
    router.push(`/panel/estadisticas?${q.toString()}`);
  }

  const presets: { label: string; desde: string; hasta: string }[] = [
    { label: "Hoy", desde: hoy, hasta: hoy },
    { label: "7 días", desde: addDays(hoy, -6), hasta: hoy },
    { label: "Mes", desde: `${hoy.slice(0, 7)}-01`, hasta: hoy },
    { label: "Trimestre", desde: quarterStart(hoy), hasta: hoy },
    { label: "Año", desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy },
  ];

  const i = dashboard.indicadores;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="staff-title" style={{ margin: 0 }}>
        Estadísticas
      </h1>

      {/* Filtros */}
      <div className="staff-card">
        <div className="staff-card__body flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => {
              const active = p.desde === desde && p.hasta === hasta;
              return (
                <button
                  key={p.label}
                  className="staff-switch"
                  data-on={active}
                  onClick={() => {
                    setDesde(p.desde);
                    setHasta(p.hasta);
                    aplicar(p.desde, p.hasta);
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <label className="staff-field">
              <span className="staff-label">Desde</span>
              <input type="date" className="staff-input" value={desde} max={hasta} onChange={(e) => setDesde(e.target.value)} />
            </label>
            <label className="staff-field">
              <span className="staff-label">Hasta</span>
              <input type="date" className="staff-input" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} />
            </label>
            {canFilterBarber && (
              <label className="staff-field">
                <span className="staff-label">Barbero</span>
                <select className="staff-input" value={barbero} onChange={(e) => setBarbero(e.target.value)} style={{ minWidth: 180 }}>
                  <option value="">Todos</option>
                  {barbers.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nombre}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="staff-check-row" style={{ alignItems: "center", paddingBottom: 10 }}>
              <input type="checkbox" className="staff-check" checked={comparar} onChange={(e) => setComparar(e.target.checked)} />
              <span>Comparar con periodo anterior</span>
            </label>
            <Button onClick={() => aplicar()}>Aplicar</Button>
          </div>
        </div>
      </div>

      {/* Indicadores */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
        <KPI label="Servicios atendidos" ind={i.servicios} fmt={num} />
        {canMoney && <KPI label="Ingresos" ind={i.ingresos} fmt={money} />}
        {canMoney && <KPI label="Ticket promedio" ind={i.ticketPromedio} fmt={money} />}
        <KPI label="Clientes nuevos" ind={i.clientesNuevos} fmt={num} />
        <KPI label="Clientes recurrentes" ind={i.clientesRecurrentes} fmt={num} />
        <KPI label="Tasa de inasistencia" ind={i.tasaInasistencia} fmt={(n) => `${n}%`} invert />
        <KPI label="Calificación promedio" ind={i.calificacion} fmt={(n) => (n ? n.toFixed(2) : "—")} />
      </div>

      {/* Gráficas de tendencia */}
      <div className={`grid grid-cols-1 gap-6 ${canMoney ? "xl:grid-cols-2" : ""}`}>
        <ChartCard titulo="Servicios en el tiempo" pregunta="¿Estamos creciendo?">
          <Tendencia data={dashboard.series.serviciosPorDia} tz={tz} format={num} />
        </ChartCard>
        {canMoney && (
          <ChartCard titulo="Ingresos en el tiempo" pregunta="¿Cuánto entra y cómo cambia?">
            <Tendencia data={dashboard.series.ingresosPorDia} tz={tz} format={money} />
          </ChartCard>
        )}
      </div>

      {/* Barras */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <ChartCard titulo="Servicios por barbero" pregunta="¿Quién atiende más?">
          <BarrasH data={dashboard.barras.porBarbero} format={num} />
        </ChartCard>
        <ChartCard titulo="Mezcla de servicios" pregunta="¿Qué se vende más?">
          <BarrasH data={dashboard.barras.porServicio} format={num} />
        </ChartCard>
        <ChartCard titulo="Origen de las reservas" pregunta="¿De dónde llegan las citas?">
          <BarrasH data={dashboard.barras.porOrigen} format={num} />
        </ChartCard>
      </div>

      {/* Tablas */}
      <Section titulo="Detalle por barbero">
        {dashboard.tablas.porBarbero.length === 0 ? (
          <p className="staff-empty">Sin servicios atendidos en el rango.</p>
        ) : (
          <table className="staff-table">
            <thead>
              <tr>
                <th>Barbero</th>
                <th className="num">Servicios</th>
                <th className="num">Inasist.</th>
                <th className="num">Calificación</th>
                {canMoney && <th className="num">Ingresos</th>}
                {canMoney && <th className="num">Comisión</th>}
              </tr>
            </thead>
            <tbody>
              {dashboard.tablas.porBarbero.map((b) => (
                <tr key={b.barbero}>
                  <td>{b.barbero}</td>
                  <td className="num">{b.servicios}</td>
                  <td className="num">{b.inasistencias}</td>
                  <td className="num">{b.calificacion != null ? b.calificacion.toFixed(2) : "—"}</td>
                  {canMoney && <td className="num">{money(b.ingresos)}</td>}
                  {canMoney && <td className="num">{money(b.comision)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section titulo="Detalle por servicio">
          {dashboard.tablas.porServicio.length === 0 ? (
            <p className="staff-empty">Sin datos en el rango.</p>
          ) : (
            <table className="staff-table">
              <thead>
                <tr>
                  <th>Servicio</th>
                  <th className="num">Cantidad</th>
                  {canMoney && <th className="num">Ingresos</th>}
                </tr>
              </thead>
              <tbody>
                {dashboard.tablas.porServicio.map((s) => (
                  <tr key={s.servicio}>
                    <td>{s.servicio}</td>
                    <td className="num">{s.cantidad}</td>
                    {canMoney && <td className="num">{money(s.ingresos)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>

        <Section titulo="Top clientes por visitas">
          {dashboard.tablas.topClientes.length === 0 ? (
            <p className="staff-empty">Sin datos en el rango.</p>
          ) : (
            <table className="staff-table">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th className="num">Visitas</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.tablas.topClientes.map((c) => (
                  <tr key={c.cliente}>
                    <td>{c.cliente}</td>
                    <td className="num">{c.visitas}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      </div>

      <p className="staff-muted" style={{ fontSize: 12 }}>
        Horas pico y ocupación por barbero, y la exportación a Excel, se habilitan en su etapa
        (ocupación requiere la capacidad del horario; export, el módulo de integraciones).
      </p>
    </div>
  );
}

function KPI({ label, ind, fmt, invert }: { label: string; ind: Indicator; fmt: (n: number) => string; invert?: boolean }) {
  const d = ind.deltaPct;
  let color = "var(--ink-3)";
  let arrow = "";
  if (d != null && d !== 0) {
    const favorable = invert ? d < 0 : d > 0;
    color = favorable ? "#3f9d6b" : "var(--vino)";
    arrow = d > 0 ? "▲" : "▼";
  }
  return (
    <div className="staff-stat">
      <div className="staff-stat__label">{label}</div>
      <div className="staff-stat__value">{fmt(ind.valor)}</div>
      <div className="staff-stat__hint" style={{ color, display: "flex", gap: 4, alignItems: "center" }}>
        {d != null ? (
          <>
            <span>{arrow}</span>
            <span className="tabular-nums">{Math.abs(d)}%</span>
            <span style={{ color: "var(--ink-3)" }}>vs. anterior</span>
          </>
        ) : (
          <span>Sin comparación</span>
        )}
      </div>
    </div>
  );
}

function ChartCard({ titulo, pregunta, children }: { titulo: string; pregunta: string; children: React.ReactNode }) {
  return (
    <div className="staff-card">
      <div className="staff-card__head">
        <h2 className="staff-card__title">{titulo}</h2>
        <span className="staff-muted">{pregunta}</span>
      </div>
      <div className="staff-card__body">{children}</div>
    </div>
  );
}

function Section({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="staff-card">
      <div className="staff-card__head">
        <h2 className="staff-card__title">{titulo}</h2>
      </div>
      <div className="staff-card__body">{children}</div>
    </div>
  );
}
