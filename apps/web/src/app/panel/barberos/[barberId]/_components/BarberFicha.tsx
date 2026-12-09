"use client";

import type { BarberDetail } from "@barberia/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { Button, Input, Label } from "@/components/ui";

import { setActiveAction, setScheduleAction, setServicesAction, updateBarberAction } from "../../actions";

const COP = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

// Orden de días: lunes primero (Colombia). diaSemana: 0=domingo … 6=sábado.
const DAYS: { dia: number; label: string }[] = [
  { dia: 1, label: "Lunes" },
  { dia: 2, label: "Martes" },
  { dia: 3, label: "Miércoles" },
  { dia: 4, label: "Jueves" },
  { dia: 5, label: "Viernes" },
  { dia: 6, label: "Sábado" },
  { dia: 0, label: "Domingo" },
];

function hhmm(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
function toMinutes(v: string): number {
  const [h, m] = v.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}
function initials(nombre: string): string {
  return nombre
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function BarberFicha({ detail }: { detail: BarberDetail }) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/panel/barberos" className="staff-link" style={{ fontWeight: 500 }}>
        ← Barberos
      </Link>

      <Cabecera detail={detail} />
      <Estadisticas detail={detail} />
      <Servicios detail={detail} />
      <Horario detail={detail} />
    </div>
  );
}

// ---------------------------------------------------------------------------

function Cabecera({ detail }: { detail: BarberDetail }) {
  const router = useRouter();
  const [editar, setEditar] = useState(false);
  const [pending, startTransition] = useTransition();

  function toggleActivo() {
    startTransition(async () => {
      await setActiveAction(detail.id, !detail.activo);
      router.refresh();
    });
  }

  return (
    <div className="staff-card" style={{ padding: 20 }}>
      <div className="flex flex-wrap items-center gap-4">
        <span
          className={`staff-avatar${detail.foto ? "" : " mono"}`}
          style={{
            width: 60,
            height: 60,
            fontSize: 20,
            ...(detail.foto ? { backgroundImage: `url("${detail.foto}")` } : {}),
          }}
          aria-hidden="true"
        >
          {detail.foto ? "" : initials(detail.nombre)}
        </span>
        <div className="flex-1">
          <h1 className="staff-title" style={{ margin: 0 }}>
            {detail.nombre}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="staff-chip">Comisión base {detail.comisionPct}%</span>
            {detail.turnosVariables && <span className="staff-chip">Turnos variables</span>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button className="staff-switch" data-on={detail.activo} onClick={toggleActivo} disabled={pending}>
            <span className="staff-switch__dot" />
            {detail.activo ? "Activo" : "Inactivo"}
          </button>
          <Button variant="ghost" onClick={() => setEditar(true)}>
            Editar
          </Button>
        </div>
      </div>

      {editar && <EditarDialog detail={detail} onClose={() => setEditar(false)} />}
    </div>
  );
}

function EditarDialog({ detail, onClose }: { detail: BarberDetail; onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [nombre, setNombre] = useState(detail.nombre);
  const [comision, setComision] = useState(String(detail.comisionPct));
  const [turnos, setTurnos] = useState(detail.turnosVariables);
  const [foto, setFoto] = useState(detail.foto ?? "");
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await updateBarberAction(detail.id, {
        nombre,
        comisionPct: Number(comision),
        turnosVariables: turnos,
        foto: foto.trim() || null,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onClose();
      router.refresh();
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-md overflow-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="staff-card__title">Editar barbero</h2>
          <button onClick={onClose} className="text-neutral-400 hover:text-neutral-700" aria-label="Cerrar">
            ✕
          </button>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ed-nombre">Nombre</Label>
            <Input id="ed-nombre" required value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ed-comision">Comisión base (%)</Label>
            <Input
              id="ed-comision"
              type="number"
              min={0}
              max={100}
              required
              value={comision}
              onChange={(e) => setComision(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ed-foto">Foto (URL)</Label>
            <Input
              id="ed-foto"
              value={foto}
              onChange={(e) => setFoto(e.target.value)}
              placeholder="/images/barbero-01.jpg"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <input type="checkbox" checked={turnos} onChange={(e) => setTurnos(e.target.checked)} />
            Turnos variables
          </label>
          {error && <p style={{ color: "var(--vino)", fontSize: 13 }}>{error}</p>}
          <Button type="submit" disabled={pending} style={{ width: "100%" }}>
            {pending ? "Guardando…" : "Guardar cambios"}
          </Button>
        </form>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Estadisticas({ detail }: { detail: BarberDetail }) {
  const s = detail.stats;
  const cards = [
    { k: "Citas", v: String(s.citasTotales), sub: `${s.citasAtendidas} atendidas` },
    { k: "Ingresos generados", v: COP.format(s.ingresosGenerados), sub: "servicios atendidos" },
    { k: "Comisión ganada", v: COP.format(s.comisionGanada), sub: "acumulada" },
    {
      k: "Calificación",
      v: s.calificacionPromedio != null ? `${s.calificacionPromedio.toFixed(1)}★` : "—",
      sub: s.calificaciones > 0 ? `${s.calificaciones} calificaciones` : "sin calificaciones",
    },
  ];
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((c) => (
        <div key={c.k} className="staff-card" style={{ padding: 18 }}>
          <div style={{ fontSize: 12, letterSpacing: ".1em", textTransform: "uppercase", color: "var(--ink-3)" }}>
            {c.k}
          </div>
          <p className="staff-metric" style={{ fontSize: 30 }}>
            {c.v}
          </p>
          <div className="staff-muted" style={{ marginTop: 6 }}>
            {c.sub}
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------

function Servicios({ detail }: { detail: BarberDetail }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [rows, setRows] = useState(
    detail.servicios.map((s) => ({
      ...s,
      override: s.comisionPct != null ? String(s.comisionPct) : "",
    })),
  );
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function setOfrecido(serviceId: string, ofrecido: boolean) {
    setRows((r) => r.map((x) => (x.serviceId === serviceId ? { ...x, ofrecido } : x)));
  }
  function setOverride(serviceId: string, override: string) {
    setRows((r) => r.map((x) => (x.serviceId === serviceId ? { ...x, override } : x)));
  }

  function guardar() {
    setMsg(null);
    const items = rows
      .filter((r) => r.ofrecido)
      .map((r) => ({
        serviceId: r.serviceId,
        comisionPct: r.override.trim() === "" ? null : Number(r.override),
      }));
    startTransition(async () => {
      const res = await setServicesAction(detail.id, items);
      if (!res.ok) setMsg({ ok: false, text: res.error });
      else {
        setMsg({ ok: true, text: "Servicios guardados." });
        router.refresh();
      }
    });
  }

  return (
    <div className="staff-card">
      <div className="staff-card__head">
        <h2 className="staff-card__title">Servicios y comisiones</h2>
        <span className="staff-muted">
          Marca los servicios que hace. El % es opcional: vacío usa la comisión base ({detail.comisionPct}%).
        </span>
      </div>
      <div className="staff-card__body">
        <div className="flex flex-col divide-y divide-neutral-100">
          {detail.servicios.length === 0 && (
            <p className="staff-empty">No hay servicios activos en la barbería.</p>
          )}
          {rows.map((r) => (
            <div key={r.serviceId} className="flex flex-wrap items-center gap-3 py-2.5">
              <label className="flex flex-1 items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={r.ofrecido}
                  onChange={(e) => setOfrecido(r.serviceId, e.target.checked)}
                />
                <span className="font-medium text-neutral-800">{r.nombre}</span>
                <span className="staff-muted">
                  {r.duracionMin}m · {COP.format(r.precio)}
                </span>
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={100}
                  placeholder={`${detail.comisionPct}`}
                  className="staff-input"
                  style={{ width: 90, height: 38 }}
                  value={r.override}
                  disabled={!r.ofrecido}
                  onChange={(e) => setOverride(r.serviceId, e.target.value)}
                  aria-label={`Comisión para ${r.nombre}`}
                />
                <span className="staff-muted">%</span>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center gap-3">
          <Button onClick={guardar} disabled={pending}>
            {pending ? "Guardando…" : "Guardar servicios"}
          </Button>
          {msg && (
            <span style={{ fontSize: 13, color: msg.ok ? "#3f9d6b" : "var(--vino)" }}>{msg.text}</span>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

type Franja = { id: string; dia: number; inicio: string; fin: string };

function Horario({ detail }: { detail: BarberDetail }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [franjas, setFranjas] = useState<Franja[]>(
    detail.horario.map((h, i) => ({
      id: `h${i}`,
      dia: h.diaSemana,
      inicio: hhmm(h.horaInicio),
      fin: hhmm(h.horaFin),
    })),
  );
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function add(dia: number) {
    setFranjas((f) => [...f, { id: `n${Date.now()}`, dia, inicio: "09:00", fin: "18:00" }]);
  }
  function remove(id: string) {
    setFranjas((f) => f.filter((x) => x.id !== id));
  }
  function edit(id: string, field: "inicio" | "fin", value: string) {
    setFranjas((f) => f.map((x) => (x.id === id ? { ...x, [field]: value } : x)));
  }

  function guardar() {
    setMsg(null);
    const blocks = franjas.map((f) => ({
      diaSemana: f.dia,
      horaInicio: toMinutes(f.inicio),
      horaFin: toMinutes(f.fin),
    }));
    startTransition(async () => {
      const res = await setScheduleAction(detail.id, blocks);
      if (!res.ok) setMsg({ ok: false, text: res.error });
      else {
        setMsg({ ok: true, text: "Horario guardado." });
        router.refresh();
      }
    });
  }

  return (
    <div className="staff-card">
      <div className="staff-card__head">
        <h2 className="staff-card__title">Horario semanal</h2>
        <span className="staff-muted">
          {detail.turnosVariables
            ? "Este barbero tiene turnos variables: el horario base aplica, y los cambios por fecha se manejan en la Agenda (bloqueos/días libres)."
            : "Franjas en que atiende cada día. Los bloqueos puntuales se manejan en la Agenda."}
        </span>
      </div>
      <div className="staff-card__body">
        <div className="flex flex-col gap-2.5">
          {DAYS.map(({ dia, label }) => {
            const delDia = franjas.filter((f) => f.dia === dia);
            return (
              <div key={dia} className="flex flex-wrap items-start gap-3 border-b border-neutral-100 py-2">
                <div className="w-24 pt-1.5 text-sm font-medium text-neutral-700">{label}</div>
                <div className="flex flex-1 flex-col gap-2">
                  {delDia.length === 0 && <span className="staff-muted pt-1.5">Descansa</span>}
                  {delDia.map((f) => (
                    <div key={f.id} className="flex items-center gap-2">
                      <input
                        type="time"
                        className="staff-input"
                        style={{ width: 120, height: 38 }}
                        value={f.inicio}
                        onChange={(e) => edit(f.id, "inicio", e.target.value)}
                        aria-label={`Inicio ${label}`}
                      />
                      <span className="staff-muted">a</span>
                      <input
                        type="time"
                        className="staff-input"
                        style={{ width: 120, height: 38 }}
                        value={f.fin}
                        onChange={(e) => edit(f.id, "fin", e.target.value)}
                        aria-label={`Fin ${label}`}
                      />
                      <button
                        onClick={() => remove(f.id)}
                        className="text-neutral-400 hover:text-neutral-700"
                        aria-label="Quitar franja"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  onClick={() => add(dia)}
                  className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs text-neutral-700 hover:bg-neutral-100"
                >
                  + Franja
                </button>
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex items-center gap-3">
          <Button onClick={guardar} disabled={pending}>
            {pending ? "Guardando…" : "Guardar horario"}
          </Button>
          {msg && (
            <span style={{ fontSize: 13, color: msg.ok ? "#3f9d6b" : "var(--vino)" }}>{msg.text}</span>
          )}
        </div>
      </div>
    </div>
  );
}
