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
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function guardar() {
    setMsg(null);
    startTransition(async () => {
      const res = await setLoyaltyConfigAction({
        visitasActivo: visitas,
        cortesGratisCada: Number(cada),
        cumpleanosActivo: cumple,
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
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={visitas}
            onChange={(e) => setVisitas(e.target.checked)}
            className="mt-1"
          />
          <span>
            <span className="font-medium text-neutral-800">Corte gratis por visitas</span>
            <span className="block staff-muted">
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
            style={{ width: 90, height: 40 }}
          />
          <span className="staff-muted">servicios atendidos</span>
        </div>

        <label className="flex items-start gap-3 border-t border-neutral-100 pt-5">
          <input
            type="checkbox"
            checked={cumple}
            onChange={(e) => setCumple(e.target.checked)}
            className="mt-1"
          />
          <span>
            <span className="font-medium text-neutral-800">Corte gratis de cumpleaños</span>
            <span className="block staff-muted">
              Para clientes con 1 año o más de antigüedad. Válido durante su mes de cumpleaños.
            </span>
          </span>
        </label>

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
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-left">
                {["Cliente", "Cumpleaños", "Faltan", "Beneficio", ""].map((h) => (
                  <th
                    key={h}
                    className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-neutral-500"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cumpleanos.map((c) => (
                <tr key={c.id} className="border-t border-neutral-100">
                  <td className="px-3 py-2 font-medium text-neutral-800">
                    {c.nombre} {c.apellido}
                  </td>
                  <td className="px-3 py-2 text-neutral-700">
                    {String(c.dia).padStart(2, "0")} {MESES[c.mes - 1]}
                  </td>
                  <td className="px-3 py-2 text-neutral-700">
                    {c.faltanDias === 0 ? "Hoy" : `${c.faltanDias} días`}
                  </td>
                  <td className="px-3 py-2">
                    {c.elegible ? (
                      <span className="staff-chip">Elegible</span>
                    ) : (
                      <span className="staff-muted">No elegible</span>
                    )}
                    {c.elegible && !c.aceptaMarketing && (
                      <span style={{ color: "var(--vino)", fontSize: 12, marginLeft: 8 }}>
                        sin promos
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">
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
