"use client";

import type { SeriePunto } from "@barberia/db";

/**
 * Barras horizontales (magnitud por categoría). Una sola serie → un solo tono (acero).
 * Marcas finas con extremo redondeado; etiqueta y valor en tintas de texto, no en el color de la marca.
 */
export function BarrasH({
  data,
  format = (n) => String(n),
  empty = "Sin datos en el rango.",
}: {
  data: { etiqueta: string; valor: number }[];
  format?: (n: number) => string;
  empty?: string;
}) {
  if (data.length === 0) return <p className="staff-empty">{empty}</p>;
  const max = Math.max(...data.map((d) => d.valor), 1);
  return (
    <div className="flex flex-col gap-2.5">
      {data.map((d) => (
        <div key={d.etiqueta} className="grid items-center gap-3" style={{ gridTemplateColumns: "120px 1fr auto" }}>
          <span className="truncate text-sm" style={{ color: "var(--ink-2)" }} title={d.etiqueta}>
            {d.etiqueta}
          </span>
          <span
            role="img"
            aria-label={`${d.etiqueta}: ${format(d.valor)}`}
            style={{
              display: "block",
              height: 14,
              borderRadius: 7,
              background: "var(--acero)",
              width: `${Math.max(2, (d.valor / max) * 100)}%`,
              minWidth: 8,
              transition: "width .3s ease",
            }}
          />
          <span
            className="text-sm tabular-nums"
            style={{ color: "var(--ink)", fontWeight: 600, minWidth: 48, textAlign: "right" }}
          >
            {format(d.valor)}
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * Línea de tendencia en el tiempo (cambio). Una serie, un tono. Área sutil + línea de 2px,
 * línea base, y puntos con tooltip nativo (<title>). Eje: primera/última fecha y el máximo.
 */
export function Tendencia({
  data,
  format = (n) => String(n),
  tz,
}: {
  data: SeriePunto[];
  format?: (n: number) => string;
  tz: string;
}) {
  if (data.length === 0) return <p className="staff-empty">Sin datos en el rango.</p>;

  const W = 720;
  const H = 200;
  const padL = 8;
  const padR = 8;
  const padT = 12;
  const padB = 24;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const max = Math.max(...data.map((d) => d.valor), 1);
  const n = data.length;
  const x = (i: number) => padL + (n === 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const y = (v: number) => padT + innerH - (v / max) * innerH;

  const pts = data.map((d, i) => `${x(i).toFixed(1)},${y(d.valor).toFixed(1)}`).join(" ");
  const area = `${padL},${padT + innerH} ${pts} ${padL + innerW},${padT + innerH}`;

  const fmtFecha = new Intl.DateTimeFormat("es-CO", { day: "2-digit", month: "short", timeZone: tz });
  const label = (k: string) => fmtFecha.format(new Date(`${k}T12:00:00.000Z`));
  const total = data.reduce((s, d) => s + d.valor, 0);
  const showDots = n <= 45;

  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <span className="staff-muted">Máximo: {format(max)}</span>
        <span className="staff-muted">Total: {format(total)}</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        role="img"
        aria-label={`Tendencia de ${n} días. Total ${format(total)}.`}
        style={{ display: "block", overflow: "visible" }}
      >
        {/* línea base */}
        <line x1={padL} y1={padT + innerH} x2={padL + innerW} y2={padT + innerH} stroke="var(--card-line)" strokeWidth="1" />
        {/* área */}
        <polygon points={area} fill="rgba(var(--acero-rgb), 0.12)" />
        {/* línea */}
        <polyline
          points={pts}
          fill="none"
          stroke="var(--acero)"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {/* puntos con tooltip nativo */}
        {showDots &&
          data.map((d, i) => (
            <circle key={d.fecha} cx={x(i)} cy={y(d.valor)} r="3" fill="var(--acero)">
              <title>{`${label(d.fecha)}: ${format(d.valor)}`}</title>
            </circle>
          ))}
        {/* etiquetas de eje: primera y última fecha */}
        <text x={padL} y={H - 6} fontSize="11" fill="var(--ink-3)">
          {label(data[0]!.fecha)}
        </text>
        <text x={padL + innerW} y={H - 6} fontSize="11" fill="var(--ink-3)" textAnchor="end">
          {label(data[n - 1]!.fecha)}
        </text>
      </svg>
    </div>
  );
}
