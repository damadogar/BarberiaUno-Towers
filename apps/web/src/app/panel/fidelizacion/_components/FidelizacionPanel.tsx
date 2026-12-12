"use client";

import type { BirthdayRow, LoyaltyConfig } from "@barberia/db";
import { useState, useTransition } from "react";

import { Button, Input, Label } from "@/components/ui";

import { setLoyaltyConfigAction } from "../actions";

const MESES = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

function waLink(celular: string): string {
  return `https://wa.me/${celular.replace(/[^0-9]/g, "")}`;
}

export function FidelizacionPanel({
  config,
  cumpleanos,
}: {
  config: LoyaltyConfig;
  cumpleanos: BirthdayRow[];
}) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="staff-title" style={{ margin: 0 }}>
        Fidelización
      </h1>

      <ConfigCard config={config} />
      <CumpleanosCard cumpleanos={cumpleanos} />
    </div>
  );
}

function ConfigCard({ config }: { config: LoyaltyConfig }) {
  const [pending, startTransition] = useTransition();
  const [visitas, setVisitas] = useState(config.visitasActivo);
  const [cada, setCada] = useState(String(config.cortesGratisCada));
  const [cumple, setCumple] = useState(config.cumpleanosActivo);
  const [winback, setWinback] = useState(config.winbackActivo);
  const [winbackDias, setWinbackDias] = useState(String(config.winbackDiasInactivo));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function guardar() {
    setMsg(null);
    startTransition(async () => {
      const res = await setLoyaltyConfigAction({
        visitasActivo: visitas,
        cortesGratisCada: Number(cada),
        cumpleanosActivo: cumple,
        winbackActivo: winback,
        winbackDiasInactivo: Number(winbackDias),
      });
      setMsg(res.ok ? { ok: true, text: "Configuración guardada." } : { ok: false, text: res.error });
    });
  }

  return (
    <div className="staff-card">
      <div className="staff-card__head">
        <h2 className="staff-card__title">Beneficios</h2>
        <span className="staff-muted">Define cómo premia la barbería a sus clientes.</span>
      </div>
      <div className="staff-card__body flex flex-col gap-5">
        <label className="staff-check-row">
          <input
            type="checkbox"
            className="staff-check"
            checked={visitas}
            onChange={(e) => setVisitas(e.target.checked)}
          />
          <span className="staff-check-row__text">
            <b>Corte gratis por visitas</b>
            <span>
              Cada cierto número de servicios atendidos, el siguiente es gratis. Se otorga solo al
              cerrar el servicio.
            </span>
          </span>
        </label>

        <div className="flex items-center gap-3 pl-7">
          <Label htmlFor="cada">Corte gratis cada</Label>
          <Input
            id="cada"
            type="number"
            min={1}
            max={100}
            value={cada}
            disabled={!visitas}
            onChange={(e) => setCada(e.target.value)}
            style={{ width: 90 }}
          />
          <span className="staff-muted">servicios atendidos</span>
        </div>

        <label className="staff-check-row" style={{ borderTop: "1px solid var(--card-line)", paddingTop: 18 }}>
          <input
            type="checkbox"
            className="staff-check"
            checked={cumple}
            onChange={(e) => setCumple(e.target.checked)}
          />
          <span className="staff-check-row__text">
            <b>Corte gratis de cumpleaños</b>
            <span>Para clientes con 1 año o más de antigüedad. Válido durante su mes de cumpleaños.</span>
          </span>
        </label>

        <label className="staff-check-row" style={{ borderTop: "1px solid var(--card-line)", paddingTop: 18 }}>
          <input
            type="checkbox"
            className="staff-check"
            checked={winback}
            onChange={(e) => setWinback(e.target.checked)}
          />
          <span className="staff-check-row__text">
            <b>Mensaje “te extrañamos”</b>
            <span>
              A quien supera su frecuencia habitual sin volver. Solo a clientes que autorizaron
              promociones. Se envía una vez por ausencia.
            </span>
          </span>
        </label>

        <div className="flex items-center gap-3 pl-7">
          <Label htmlFor="winbackDias">Inactividad (historial escaso)</Label>
          <Input
            id="winbackDias"
            type="number"
            min={7}
            max={365}
            value={winbackDias}
            disabled={!winback}
            onChange={(e) => setWinbackDias(e.target.value)}
            style={{ width: 90 }}
          />
          <span className="staff-muted">días sin volver</span>
        </div>

        <div className="flex items-center gap-3">
          <Button onClick={guardar} disabled={pending}>
            {pending ? "Guardando…" : "Guardar configuración"}
          </Button>
          {msg && (
            <span style={{ fontSize: 13, color: msg.ok ? "#3f9d6b" : "var(--vino)" }}>{msg.text}</span>
          )}
        </div>
      </div>
    </div>
  );
}

function CumpleanosCard({ cumpleanos }: { cumpleanos: BirthdayRow[] }) {
  return (
    <div className="staff-card">
      <div className="staff-card__head">
        <h2 className="staff-card__title">Cumpleaños — próximos 30 días</h2>
        <span className="staff-muted">
          “Elegible” = 1 año o más de antigüedad. “Promos” = autorizó recibir promociones.
        </span>
      </div>
      <div className="staff-card__body">
        {cumpleanos.length === 0 ? (
          <p className="staff-empty">Ningún cliente cumple años en los próximos 30 días.</p>
        ) : (
          <table className="staff-table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Cumpleaños</th>
                <th>Faltan</th>
                <th>Beneficio</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {cumpleanos.map((c) => (
                <tr key={c.id}>
                  <td>
                    {c.nombre} {c.apellido}
                  </td>
                  <td>
                    {String(c.dia).padStart(2, "0")} {MESES[c.mes - 1]}
                  </td>
                  <td>{c.faltanDias === 0 ? "Hoy" : `${c.faltanDias} días`}</td>
                  <td>
                    {c.elegible ? (
                      <span className="staff-chip">Elegible</span>
                    ) : (
                      <span className="staff-muted">No elegible</span>
                    )}
                    {c.elegible && !c.aceptaMarketing && (
                      <span style={{ color: "var(--vino)", fontSize: 12, marginLeft: 8 }}>sin promos</span>
                    )}
                  </td>
                  <td>
                    <a
                      className="staff-link"
                      style={{ fontWeight: 500 }}
                      href={waLink(c.celular)}
                      target="_blank"
                      rel="noopener"
                    >
                      WhatsApp
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
