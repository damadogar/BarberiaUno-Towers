"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, Input, Label } from "@/components/ui";

import {
  changeStatusAction,
  closeServiceAction,
  createAppointmentAction,
  createBlockAction,
  createDayOffAction,
  deleteExceptionAction,
  fetchSlotsAction,
} from "../actions";
import {
  addDaysKey,
  formatFechaCorta,
  formatFechaLarga,
  formatHora,
  hhmmToMinutes,
  minutesToHHMM,
  mondayOfKey,
  todayKey,
  weekKeys,
} from "./agenda-utils";

// ---------------------------------------------------------------------------
// Tipos y etiquetas
// ---------------------------------------------------------------------------

export interface AgendaRowSer {
  id: string;
  inicioIso: string;
  finIso: string;
  estado: "PENDIENTE" | "CONFIRMADA" | "ATENDIDA" | "NO_LLEGO" | "CANCELADA";
  origen: "WHATSAPP" | "WEB" | "ASESOR" | "SIN_CITA";
  barberId: string;
  barberNombre: string;
  clienteNombre: string;
  clienteCelular: string;
  servicioNombre: string;
  servicioDuracionMin: number;
  servicioPrecio: number;
  cerrada: boolean;
}

export interface ExceptionSer {
  id: string;
  barberId: string;
  barberNombre: string;
  tipo: "LIBRE" | "HORARIO_ESPECIAL" | "BLOQUEO";
  horaInicio: number | null;
  horaFin: number | null;
}

interface BarberOpt {
  id: string;
  nombre: string;
}
interface ServiceOpt {
  id: string;
  nombre: string;
  duracionMin: number;
  precio: number;
}

export interface AgendaClientProps {
  tz: string;
  vista: "dia" | "semana" | "lista";
  dateKey: string;
  isBarbero: boolean;
  barbers: BarberOpt[];
  services: ServiceOpt[];
  selectedBarberId: string | null;
  filters: { estado: string | null; serviceId: string | null; origen: string | null };
  appointments: AgendaRowSer[];
  exceptions: ExceptionSer[];
}

const ESTADO_LABEL: Record<AgendaRowSer["estado"], string> = {
  PENDIENTE: "Pendiente",
  CONFIRMADA: "Confirmada",
  ATENDIDA: "Atendida",
  NO_LLEGO: "No llegó",
  CANCELADA: "Cancelada",
};

const ESTADO_BADGE: Record<AgendaRowSer["estado"], string> = {
  PENDIENTE: "bg-amber-100 text-amber-800",
  CONFIRMADA: "bg-sky-100 text-sky-800",
  ATENDIDA: "bg-emerald-100 text-emerald-800",
  NO_LLEGO: "bg-rose-100 text-rose-800",
  CANCELADA: "bg-neutral-200 text-neutral-500",
};

const ORIGEN_LABEL: Record<AgendaRowSer["origen"], string> = {
  WHATSAPP: "WhatsApp",
  WEB: "Web",
  ASESOR: "Manual",
  SIN_CITA: "Sin cita",
};

const MEDIO_LABEL: Record<string, string> = {
  EFECTIVO: "Efectivo",
  TARJETA: "Tarjeta",
  TRANSFERENCIA: "Transferencia",
  OTRO: "Otro",
};

const MONEY = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

function dayKeyOf(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));
}

// ---------------------------------------------------------------------------
// Componente principal
// ---------------------------------------------------------------------------

type Modal =
  | { kind: "nueva" | "walkin" }
  | { kind: "bloqueo" }
  | { kind: "cerrar"; appt: AgendaRowSer }
  | null;

export default function AgendaClient(props: AgendaClientProps) {
  const { tz, vista, dateKey, isBarbero, barbers, services, exceptions } = props;
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [modal, setModal] = useState<Modal>(null);

  function setParams(patch: Record<string, string | null>) {
    const next = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    router.push(`${pathname}?${next.toString()}`);
  }

  const step = vista === "semana" ? 7 : 1;
  const prevKey = addDaysKey(dateKey, -step);
  const nextKey = addDaysKey(dateKey, step);

  const lunes = mondayOfKey(dateKey);
  const domingo = addDaysKey(lunes, 6);
  const tituloFecha =
    vista === "semana"
      ? `Semana del ${formatFechaCorta(lunes)} al ${formatFechaCorta(domingo)}`
      : vista === "lista"
        ? `Desde ${formatFechaLarga(dateKey)} (30 días)`
        : formatFechaLarga(dateKey);

  return (
    <div className="flex flex-col gap-4">
      {/* Encabezado */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="staff-title" style={{ margin: 0 }}>Agenda</h1>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setModal({ kind: "nueva" })}>Nueva cita</Button>
          <Button variant="ghost" onClick={() => setModal({ kind: "walkin" })}>
            Walk-in
          </Button>
          <Button variant="ghost" onClick={() => setModal({ kind: "bloqueo" })}>
            Bloquear
          </Button>
        </div>
      </div>

      {/* Barra de controles */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-white p-3">
        {/* Vistas */}
        <div className="flex rounded-md border border-neutral-300 p-0.5">
          {(["dia", "semana", "lista"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setParams({ vista: v })}
              className={`rounded px-3 py-1.5 text-sm capitalize ${
                vista === v
                  ? "bg-[#1c1a17] text-[#f4f1ea]"
                  : "text-neutral-600 hover:bg-neutral-100"
              }`}
              aria-pressed={vista === v}
            >
              {v === "dia" ? "Día" : v}
            </button>
          ))}
        </div>

        {/* Navegación de fecha */}
        <div className="flex items-center gap-1">
          <Button variant="ghost" onClick={() => setParams({ fecha: prevKey })} aria-label="Anterior">
            ‹
          </Button>
          <Button variant="ghost" onClick={() => setParams({ fecha: todayKey(tz) })}>
            Hoy
          </Button>
          <Button variant="ghost" onClick={() => setParams({ fecha: nextKey })} aria-label="Siguiente">
            ›
          </Button>
          <Input
            type="date"
            value={dateKey}
            onChange={(e) => setParams({ fecha: e.target.value })}
            className="w-auto"
          />
        </div>

        {/* Filtro de barbero */}
        {!isBarbero && (
          <select
            value={props.selectedBarberId ?? ""}
            onChange={(e) => setParams({ barbero: e.target.value || null })}
            className="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm"
          >
            <option value="">Todos los barberos</option>
            {barbers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.nombre}
              </option>
            ))}
          </select>
        )}

        {/* Filtros extra (solo en lista) */}
        {vista === "lista" && (
          <>
            <select
              value={props.filters.estado ?? ""}
              onChange={(e) => setParams({ estado: e.target.value || null })}
              className="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm"
            >
              <option value="">Todos los estados</option>
              {Object.entries(ESTADO_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select
              value={props.filters.serviceId ?? ""}
              onChange={(e) => setParams({ servicio: e.target.value || null })}
              className="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm"
            >
              <option value="">Todos los servicios</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </select>
            <select
              value={props.filters.origen ?? ""}
              onChange={(e) => setParams({ origen: e.target.value || null })}
              className="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm"
            >
              <option value="">Todos los orígenes</option>
              {Object.entries(ORIGEN_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </>
        )}
      </div>

      <p className="text-sm text-neutral-500">{tituloFecha}</p>

      {/* Cuerpo */}
      <AgendaBody
        {...props}
        onCerrar={(appt) => setModal({ kind: "cerrar", appt })}
      />

      {/* Diálogos */}
      {modal?.kind === "nueva" && (
        <CitaDialog
          origen="ASESOR"
          titulo="Nueva cita"
          tz={tz}
          dateKey={dateKey}
          barbers={barbers}
          services={services}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === "walkin" && (
        <CitaDialog
          origen="SIN_CITA"
          titulo="Walk-in (cliente sin cita)"
          tz={tz}
          dateKey={todayKey(tz)}
          barbers={barbers}
          services={services}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === "bloqueo" && (
        <BloqueoDialog
          dateKey={dateKey}
          barbers={barbers}
          exceptions={exceptions}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === "cerrar" && (
        <CerrarDialog appt={modal.appt} onClose={() => setModal(null)} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cuerpo: agrupación según la vista
// ---------------------------------------------------------------------------

function AgendaBody(props: AgendaClientProps & { onCerrar: (a: AgendaRowSer) => void }) {
  const { vista, tz, dateKey, appointments, exceptions, onCerrar, selectedBarberId } = props;

  if (appointments.length === 0 && exceptions.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-neutral-300 p-10 text-center text-sm text-neutral-500">
        No hay citas {vista === "dia" ? "para este día" : "en este rango"}.
      </div>
    );
  }

  if (vista === "semana") {
    const dias = weekKeys(dateKey);
    return (
      <div className="flex flex-col gap-4">
        {dias.map((dk) => {
          const delDia = appointments.filter((a) => dayKeyOf(a.inicioIso, tz) === dk);
          return (
            <section key={dk}>
              <h3 className="mb-2 text-sm font-semibold text-neutral-700">
                {formatFechaLarga(dk)}{" "}
                <span className="font-normal text-neutral-400">({delDia.length})</span>
              </h3>
              {delDia.length === 0 ? (
                <p className="pl-1 text-sm text-neutral-400">Sin citas.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {delDia.map((a) => (
                    <ApptRow key={a.id} appt={a} tz={tz} onCerrar={onCerrar} />
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    );
  }

  // día / lista: posible agrupación por barbero (solo día, sin barbero filtrado)
  const groupByBarber = vista === "dia" && !selectedBarberId;
  if (groupByBarber) {
    const barberIds = [...new Set(appointments.map((a) => a.barberId))];
    return (
      <div className="flex flex-col gap-5">
        {exceptions.length > 0 && <ExceptionList exceptions={exceptions} />}
        {barberIds.map((bid) => {
          const delBarbero = appointments.filter((a) => a.barberId === bid);
          return (
            <section key={bid}>
              <h3 className="mb-2 text-sm font-semibold text-neutral-700">
                {delBarbero[0]?.barberNombre}
              </h3>
              <ul className="flex flex-col gap-2">
                {delBarbero.map((a) => (
                  <ApptRow key={a.id} appt={a} tz={tz} onCerrar={onCerrar} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {exceptions.length > 0 && <ExceptionList exceptions={exceptions} />}
      <ul className="flex flex-col gap-2">
        {appointments.map((a) => (
          <ApptRow key={a.id} appt={a} tz={tz} onCerrar={onCerrar} conFecha={vista === "lista"} />
        ))}
      </ul>
    </div>
  );
}

function ExceptionList({ exceptions }: { exceptions: ExceptionSer[] }) {
  const [pending, start] = useTransition();
  return (
    <ul className="flex flex-col gap-1">
      {exceptions.map((e) => (
        <li
          key={e.id}
          className="flex items-center justify-between rounded-md bg-neutral-100 px-3 py-2 text-sm text-neutral-600"
        >
          <span>
            {e.barberNombre} ·{" "}
            {e.tipo === "LIBRE"
              ? "Día libre"
              : `Bloqueo ${minutesToHHMM(e.horaInicio ?? 0)}–${minutesToHHMM(e.horaFin ?? 0)}`}
          </span>
          <button
            className="text-xs text-neutral-500 underline hover:text-neutral-800 disabled:opacity-50"
            disabled={pending}
            onClick={() => start(() => void deleteExceptionAction({ id: e.id }))}
          >
            Quitar
          </button>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Fila de cita + menú de acciones
// ---------------------------------------------------------------------------

function ApptRow({
  appt,
  tz,
  onCerrar,
  conFecha,
}: {
  appt: AgendaRowSer;
  tz: string;
  onCerrar: (a: AgendaRowSer) => void;
  conFecha?: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function act(estado: AgendaRowSer["estado"]) {
    setError(null);
    start(async () => {
      const r = await changeStatusAction({ appointmentId: appt.id, estado });
      if (!r.ok) setError(r.error);
    });
  }

  const terminal = appt.estado === "ATENDIDA" || appt.estado === "CANCELADA";

  return (
    <li className="rounded-lg border border-neutral-200 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-sm font-semibold text-neutral-900">
            {conFecha && <span className="mr-1 text-neutral-400">{formatFechaCorta(
              new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(appt.inicioIso)),
            )}</span>}
            {formatHora(new Date(appt.inicioIso), tz)}–{formatHora(new Date(appt.finIso), tz)}
          </span>
          <div>
            <p className="text-sm font-medium text-neutral-900">{appt.clienteNombre}</p>
            <p className="text-xs text-neutral-500">
              {appt.servicioNombre} · {appt.barberNombre} · {ORIGEN_LABEL[appt.origen]}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${ESTADO_BADGE[appt.estado]}`}
          >
            {ESTADO_LABEL[appt.estado]}
          </span>
          {appt.cerrada && (
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs text-emerald-700">
              Cerrada
            </span>
          )}
        </div>
      </div>

      {/* Acciones */}
      <div className="mt-2 flex flex-wrap gap-1.5 border-t border-neutral-100 pt-2">
        {appt.estado === "PENDIENTE" && (
          <ActBtn onClick={() => act("CONFIRMADA")} pending={pending}>
            Confirmar
          </ActBtn>
        )}
        {!terminal && !appt.cerrada && (
          <ActBtn onClick={() => onCerrar(appt)} pending={false} primary>
            Cerrar servicio
          </ActBtn>
        )}
        {!terminal && (
          <>
            <ActBtn onClick={() => act("NO_LLEGO")} pending={pending}>
              No llegó
            </ActBtn>
            <ActBtn onClick={() => act("CANCELADA")} pending={pending}>
              Cancelar
            </ActBtn>
          </>
        )}
        <a
          href={`https://wa.me/${appt.clienteCelular.replace(/[^0-9]/g, "")}`}
          target="_blank"
          rel="noopener"
          className="rounded-md px-2 py-1 text-xs text-emerald-700 hover:bg-emerald-50"
        >
          WhatsApp
        </a>
      </div>
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </li>
  );
}

function ActBtn({
  children,
  onClick,
  pending,
  primary,
}: {
  children: React.ReactNode;
  onClick: () => void;
  pending: boolean;
  primary?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={pending}
      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
        primary
          ? "bg-[#1c1a17] text-[#f4f1ea] hover:bg-[#9c5a33]"
          : "border border-neutral-300 text-neutral-700 hover:bg-neutral-100"
      }`}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Modal genérico
// ---------------------------------------------------------------------------

function Modal({
  titulo,
  onClose,
  children,
}: {
  titulo: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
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
          <h2 className="staff-card__title">{titulo}</h2>
          <button onClick={onClose} className="text-neutral-400 hover:text-neutral-700" aria-label="Cerrar">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Diálogo: nueva cita / walk-in
// ---------------------------------------------------------------------------

function CitaDialog({
  origen,
  titulo,
  tz,
  dateKey,
  barbers,
  services,
  onClose,
}: {
  origen: "ASESOR" | "SIN_CITA";
  titulo: string;
  tz: string;
  dateKey: string;
  barbers: BarberOpt[];
  services: ServiceOpt[];
  onClose: () => void;
}) {
  const [barberId, setBarberId] = useState(barbers[0]?.id ?? "");
  const [serviceId, setServiceId] = useState(services[0]?.id ?? "");
  const [fecha, setFecha] = useState(dateKey);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [slot, setSlot] = useState("");
  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [celular, setCelular] = useState("");
  const [acepta, setAcepta] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingSlots, startSlots] = useTransition();
  const [saving, startSave] = useTransition();

  function buscarHoras() {
    setError(null);
    setSlots(null);
    setSlot("");
    startSlots(async () => {
      const r = await fetchSlotsAction({ barberId, serviceId, dateKey: fecha });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setSlots(r.slots);
    });
  }

  function guardar() {
    setError(null);
    if (!slot) {
      setError("Elige una hora.");
      return;
    }
    startSave(async () => {
      const r = await createAppointmentAction({
        barberId,
        serviceId,
        startUtc: slot,
        origen,
        cliente: { nombre, apellido, celular, aceptaDatos: acepta },
      });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      onClose();
    });
  }

  return (
    <Modal titulo={titulo} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label>Barbero</Label>
            <select
              value={barberId}
              onChange={(e) => setBarberId(e.target.value)}
              className="mt-1 h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm"
            >
              {barbers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nombre}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>Servicio</Label>
            <select
              value={serviceId}
              onChange={(e) => setServiceId(e.target.value)}
              className="mt-1 h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm"
            >
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre} ({s.duracionMin}m)
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Label>Fecha</Label>
            <Input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className="mt-1" />
          </div>
          <Button variant="ghost" onClick={buscarHoras} disabled={loadingSlots}>
            {loadingSlots ? "Buscando…" : "Buscar horas"}
          </Button>
        </div>

        {slots !== null && (
          <div>
            <Label>Hora</Label>
            {slots.length === 0 ? (
              <p className="mt-1 text-sm text-neutral-500">No hay horas libres ese día.</p>
            ) : (
              <select
                value={slot}
                onChange={(e) => setSlot(e.target.value)}
                className="mt-1 h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm"
              >
                <option value="">Elige una hora…</option>
                {slots.map((s) => (
                  <option key={s} value={s}>
                    {formatHora(new Date(s), tz)}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        <hr className="border-neutral-200" />
        <p className="text-xs font-medium text-neutral-500">Cliente</p>
        <div className="grid grid-cols-2 gap-2">
          <Input placeholder="Nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          <Input placeholder="Apellido" value={apellido} onChange={(e) => setApellido(e.target.value)} />
        </div>
        <Input placeholder="Celular (+57…)" value={celular} onChange={(e) => setCelular(e.target.value)} />
        <label className="flex items-start gap-2 text-xs text-neutral-600">
          <input
            type="checkbox"
            checked={acepta}
            onChange={(e) => setAcepta(e.target.checked)}
            className="mt-0.5"
          />
          El cliente autoriza el tratamiento de sus datos (Ley 1581).
        </label>

        {error && <p className="text-sm text-rose-600">{error}</p>}
        <Button onClick={guardar} disabled={saving}>
          {saving ? "Guardando…" : "Crear cita"}
        </Button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Diálogo: bloqueo / día libre
// ---------------------------------------------------------------------------

function BloqueoDialog({
  dateKey,
  barbers,
  onClose,
}: {
  dateKey: string;
  barbers: BarberOpt[];
  exceptions: ExceptionSer[];
  onClose: () => void;
}) {
  const [barberId, setBarberId] = useState(barbers[0]?.id ?? "");
  const [fecha, setFecha] = useState(dateKey);
  const [desde, setDesde] = useState("13:00");
  const [hasta, setHasta] = useState("14:00");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();

  function bloquear() {
    setError(null);
    const hi = hhmmToMinutes(desde);
    const hf = hhmmToMinutes(hasta);
    if (Number.isNaN(hi) || Number.isNaN(hf)) {
      setError("Horas inválidas (usa HH:MM).");
      return;
    }
    startSave(async () => {
      const r = await createBlockAction({ barberId, dateKey: fecha, horaInicio: hi, horaFin: hf });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      onClose();
    });
  }

  function diaLibre() {
    setError(null);
    startSave(async () => {
      const r = await createDayOffAction({ barberId, dateKey: fecha });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      onClose();
    });
  }

  return (
    <Modal titulo="Bloquear agenda" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <div>
          <Label>Barbero</Label>
          <select
            value={barberId}
            onChange={(e) => setBarberId(e.target.value)}
            className="mt-1 h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm"
          >
            {barbers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.nombre}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label>Fecha</Label>
          <Input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className="mt-1" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label>Desde</Label>
            <Input value={desde} onChange={(e) => setDesde(e.target.value)} placeholder="13:00" className="mt-1" />
          </div>
          <div>
            <Label>Hasta</Label>
            <Input value={hasta} onChange={(e) => setHasta(e.target.value)} placeholder="14:00" className="mt-1" />
          </div>
        </div>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex gap-2">
          <Button onClick={bloquear} disabled={saving} className="flex-1">
            Bloquear franja
          </Button>
          <Button variant="ghost" onClick={diaLibre} disabled={saving}>
            Día libre
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Diálogo: cerrar servicio
// ---------------------------------------------------------------------------

function CerrarDialog({ appt, onClose }: { appt: AgendaRowSer; onClose: () => void }) {
  const [asistio, setAsistio] = useState(true);
  const [valor, setValor] = useState(String(appt.servicioPrecio));
  const [medio, setMedio] = useState("EFECTIVO");
  const [propina, setPropina] = useState("0");
  const [gratis, setGratis] = useState(false);
  const [motivo, setMotivo] = useState("FIDELIZACION");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();

  function cerrar() {
    setError(null);
    startSave(async () => {
      const r = await closeServiceAction({
        appointmentId: appt.id,
        asistio,
        valorCobrado: gratis ? 0 : Number(valor) || 0,
        medioPago: asistio && !gratis ? (medio as "EFECTIVO" | "TARJETA" | "TRANSFERENCIA" | "OTRO") : undefined,
        propina: Number(propina) || 0,
        motivoGratis: gratis ? (motivo as "CUMPLEANOS" | "FIDELIZACION") : undefined,
      });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      onClose();
    });
  }

  return (
    <Modal titulo="Cerrar servicio" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-neutral-600">
          {appt.clienteNombre} · {appt.servicioNombre} · {MONEY.format(appt.servicioPrecio)}
        </p>

        <div className="flex gap-2">
          <button
            onClick={() => setAsistio(true)}
            className={`flex-1 rounded-md border px-3 py-2 text-sm ${
              asistio ? "border-emerald-500 bg-emerald-50 text-emerald-800" : "border-neutral-300"
            }`}
          >
            Asistió
          </button>
          <button
            onClick={() => setAsistio(false)}
            className={`flex-1 rounded-md border px-3 py-2 text-sm ${
              !asistio ? "border-rose-500 bg-rose-50 text-rose-800" : "border-neutral-300"
            }`}
          >
            No llegó
          </button>
        </div>

        {asistio && (
          <>
            <label className="flex items-center gap-2 text-sm text-neutral-600">
              <input type="checkbox" checked={gratis} onChange={(e) => setGratis(e.target.checked)} />
              Servicio gratis (cumpleaños / fidelización)
            </label>

            {gratis ? (
              <div>
                <Label>Motivo</Label>
                <select
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm"
                >
                  <option value="FIDELIZACION">Fidelización</option>
                  <option value="CUMPLEANOS">Cumpleaños</option>
                </select>
              </div>
            ) : (
              <>
                <div>
                  <Label>Valor cobrado</Label>
                  <Input
                    type="number"
                    value={valor}
                    onChange={(e) => setValor(e.target.value)}
                    className="mt-1"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Medio de pago</Label>
                    <select
                      value={medio}
                      onChange={(e) => setMedio(e.target.value)}
                      className="mt-1 h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm"
                    >
                      {Object.entries(MEDIO_LABEL).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label>Propina</Label>
                    <Input
                      type="number"
                      value={propina}
                      onChange={(e) => setPropina(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {error && <p className="text-sm text-rose-600">{error}</p>}
        <Button onClick={cerrar} disabled={saving}>
          {saving ? "Guardando…" : "Guardar cierre"}
        </Button>
      </div>
    </Modal>
  );
}
