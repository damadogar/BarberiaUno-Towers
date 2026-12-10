"use client";

import type { BarberListRow } from "@barberia/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { Button, Input, Label } from "@/components/ui";

import { createBarberAction, setActiveAction } from "../actions";

function initials(nombre: string): string {
  return nombre
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function BarberosList({ barberos }: { barberos: BarberListRow[] }) {
  const [nuevo, setNuevo] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="staff-title" style={{ margin: 0 }}>
          Barberos
        </h1>
        <Button onClick={() => setNuevo(true)}>Nuevo barbero</Button>
      </div>

      <div className="staff-card">
        {barberos.length === 0 ? (
          <p className="staff-empty">Aún no hay barberos. Crea el primero con “Nuevo barbero”.</p>
        ) : (
          <table className="staff-table">
            <thead>
              <tr>
                <th>Barbero</th>
                <th className="num">Comisión</th>
                <th className="num">Servicios</th>
                <th>Horario</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {barberos.map((b) => (
                <BarberRow key={b.id} barbero={b} />
              ))}
            </tbody>
          </table>
        )}
      </div>

      {nuevo && <NuevoBarberoDialog onClose={() => setNuevo(false)} />}
    </div>
  );
}

function BarberRow({ barbero }: { barbero: BarberListRow }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function toggle() {
    setError(null);
    startTransition(async () => {
      const res = await setActiveAction(barbero.id, !barbero.activo);
      if (!res.ok) setError(res.error);
      else router.refresh();
    });
  }

  return (
    <tr>
      <td>
        <div className="flex items-center gap-3">
          <span
            className={`staff-avatar${barbero.foto ? "" : " mono"}`}
            style={barbero.foto ? { backgroundImage: `url("${barbero.foto}")` } : undefined}
            aria-hidden="true"
          >
            {barbero.foto ? "" : initials(barbero.nombre)}
          </span>
          <Link href={`/panel/barberos/${barbero.id}`} className="staff-link">
            {barbero.nombre}
          </Link>
          {barbero.turnosVariables && <span className="staff-chip">Turnos variables</span>}
        </div>
      </td>
      <td className="num">{barbero.comisionPct}%</td>
      <td className="num">{barbero.serviciosCount}</td>
      <td>
        {barbero.tieneHorario ? (
          <span className="staff-muted">Definido</span>
        ) : (
          <span style={{ color: "var(--vino)", fontSize: 13 }}>Sin horario</span>
        )}
      </td>
      <td>
        <button
          className="staff-switch"
          data-on={barbero.activo}
          onClick={toggle}
          disabled={pending}
          title={barbero.activo ? "Desactivar" : "Activar"}
        >
          <span className="staff-switch__dot" />
          {barbero.activo ? "Activo" : "Inactivo"}
        </button>
        {error && <p style={{ color: "var(--vino)", fontSize: 12, marginTop: 4 }}>{error}</p>}
      </td>
    </tr>
  );
}

function NuevoBarberoDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [nombre, setNombre] = useState("");
  const [comision, setComision] = useState("40");
  const [turnos, setTurnos] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const pct = Number(comision);
    startTransition(async () => {
      const res = await createBarberAction({
        nombre,
        comisionPct: pct,
        turnosVariables: turnos,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.push(`/panel/barberos/${res.id}`);
    });
  }

  return (
    <div className="staff-dialog-overlay" onClick={onClose}>
      <div className="staff-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="staff-dialog__head">
          <h2 className="staff-dialog__title">Nuevo barbero</h2>
          <button onClick={onClose} className="staff-dialog__close" aria-label="Cerrar">
            ✕
          </button>
        </div>
        <form onSubmit={submit} className="staff-dialog__body flex flex-col gap-4">
          <div className="staff-field">
            <Label htmlFor="nb-nombre">Nombre</Label>
            <Input
              id="nb-nombre"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Nombre y apellido"
            />
          </div>
          <div className="staff-field">
            <Label htmlFor="nb-comision">Comisión (%)</Label>
            <Input
              id="nb-comision"
              type="number"
              min={0}
              max={100}
              step={1}
              required
              value={comision}
              onChange={(e) => setComision(e.target.value)}
            />
          </div>
          <label className="staff-check-row">
            <input
              type="checkbox"
              className="staff-check"
              checked={turnos}
              onChange={(e) => setTurnos(e.target.checked)}
            />
            <span>Turnos variables (horario cambia por fecha)</span>
          </label>
          {error && <p style={{ color: "var(--vino)", fontSize: 13 }}>{error}</p>}
          <Button type="submit" disabled={pending} style={{ width: "100%" }}>
            {pending ? "Creando…" : "Crear barbero"}
          </Button>
        </form>
      </div>
    </div>
  );
}
