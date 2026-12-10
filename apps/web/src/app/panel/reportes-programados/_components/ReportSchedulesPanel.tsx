"use client";

import type { ReportFrecuencia, ReportScheduleRow, ReportTipo } from "@barberia/db";
import { useState, useTransition } from "react";

import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui";

import {
  createReportScheduleAction,
  deleteReportScheduleAction,
  toggleReportScheduleAction,
} from "../actions";

// Etiquetas locales (no se importan de @barberia/db para no arrastrar Prisma al bundle cliente).
const REPORT_TIPO_LABEL: Record<ReportTipo, string> = {
  SERVICIOS_TOTALES: "Servicios totales",
  SERVICIOS_POR_BARBERO: "Servicios por barbero",
  CRECIMIENTO_MENSUAL: "Crecimiento mensual",
};
const REPORT_FRECUENCIA_LABEL: Record<ReportFrecuencia, string> = {
  DIARIA: "Diaria",
  SEMANAL: "Semanal",
  MENSUAL: "Mensual",
};

const TIPOS: ReportTipo[] = ["SERVICIOS_TOTALES", "SERVICIOS_POR_BARBERO", "CRECIMIENTO_MENSUAL"];
const FRECUENCIAS: ReportFrecuencia[] = ["DIARIA", "SEMANAL", "MENSUAL"];

// El crecimiento mensual solo tiene sentido mensual (§6.6).
function frecuenciasDe(tipo: ReportTipo): ReportFrecuencia[] {
  return tipo === "CRECIMIENTO_MENSUAL" ? ["MENSUAL"] : FRECUENCIAS;
}

export function ReportSchedulesPanel({
  schedules,
  email,
}: {
  schedules: ReportScheduleRow[];
  email: string;
}) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="staff-title" style={{ margin: 0 }}>
        Reportes programados
      </h1>
      <p className="staff-muted" style={{ marginTop: -12 }}>
        Se generan automáticamente y se envían a tu correo ({email}) cada mañana. No incluyen
        valores de dinero.
      </p>

      <AgregarCard />
      <ListaCard schedules={schedules} />
    </div>
  );
}

function AgregarCard() {
  const [tipo, setTipo] = useState<ReportTipo>("SERVICIOS_TOTALES");
  const [frecuencia, setFrecuencia] = useState<ReportFrecuencia>("SEMANAL");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const frecs = frecuenciasDe(tipo);
  const frecEfectiva = frecs.includes(frecuencia) ? frecuencia : frecs[0]!;

  function agregar() {
    setMsg(null);
    start(async () => {
      const r = await createReportScheduleAction({ reporte: tipo, frecuencia: frecEfectiva });
      if (r.ok) setMsg({ ok: true, text: "Reporte programado agregado." });
      else setMsg({ ok: false, text: r.error });
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Agregar un reporte</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-end gap-3">
          <label className="staff-field" style={{ minWidth: 200 }}>
            <span className="staff-label">Reporte</span>
            <select
              className="staff-input"
              value={tipo}
              onChange={(e) => setTipo(e.target.value as ReportTipo)}
            >
              {TIPOS.map((t) => (
                <option key={t} value={t}>
                  {REPORT_TIPO_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
          <label className="staff-field" style={{ minWidth: 160 }}>
            <span className="staff-label">Frecuencia</span>
            <select
              className="staff-input"
              value={frecEfectiva}
              onChange={(e) => setFrecuencia(e.target.value as ReportFrecuencia)}
              disabled={frecs.length === 1}
            >
              {frecs.map((f) => (
                <option key={f} value={f}>
                  {REPORT_FRECUENCIA_LABEL[f]}
                </option>
              ))}
            </select>
          </label>
          <Button onClick={agregar} disabled={pending}>
            {pending ? "Agregando…" : "Agregar"}
          </Button>
          {msg && (
            <span style={{ fontSize: 13, color: msg.ok ? "#3f9d6b" : "var(--vino)" }}>
              {msg.text}
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function ListaCard({ schedules }: { schedules: ReportScheduleRow[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tus reportes</CardTitle>
      </CardHeader>
      {schedules.length === 0 ? (
        <CardContent>
          <p className="staff-empty">Aún no tienes reportes programados.</p>
        </CardContent>
      ) : (
        <table className="staff-table">
          <thead>
            <tr>
              <th>Reporte</th>
              <th>Frecuencia</th>
              <th>Estado</th>
              <th style={{ textAlign: "right" }}>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {schedules.map((s) => (
              <FilaReporte key={s.id} s={s} />
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function FilaReporte({ s }: { s: ReportScheduleRow }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [activo, setActivo] = useState(s.activo);

  function toggle() {
    setError(null);
    const next = !activo;
    start(async () => {
      const r = await toggleReportScheduleAction({ id: s.id, activo: next });
      if (r.ok) setActivo(next);
      else setError(r.error);
    });
  }

  function eliminar() {
    setError(null);
    start(async () => {
      const r = await deleteReportScheduleAction({ id: s.id });
      if (!r.ok) setError(r.error);
    });
  }

  return (
    <tr>
      <td>{REPORT_TIPO_LABEL[s.reporte]}</td>
      <td>{REPORT_FRECUENCIA_LABEL[s.frecuencia]}</td>
      <td>
        <button
          type="button"
          className="staff-switch"
          data-on={activo ? "true" : "false"}
          onClick={toggle}
          disabled={pending}
          aria-pressed={activo}
        >
          <span className="staff-switch__dot" />
          {activo ? "Activo" : "Pausado"}
        </button>
      </td>
      <td style={{ textAlign: "right" }}>
        <button
          type="button"
          onClick={eliminar}
          disabled={pending}
          className="text-xs underline"
          style={{ color: "var(--vino)" }}
        >
          Eliminar
        </button>
        {error && (
          <span style={{ color: "var(--vino)", fontSize: 12, marginLeft: 8 }}>{error}</span>
        )}
      </td>
    </tr>
  );
}
