"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/** Datos que el servidor pasa al asistente (ya resueltos del catálogo real). */
export interface WizardService {
  id: string;
  nombre: string;
  duracionMin: number;
  precio: number;
  img: string | null;
  descripcion: string | null;
}
export interface WizardBarber {
  id: string;
  nombre: string;
  rol: string;
  img: string | null;
  mono: string;
  serviceIds: string[];
}
interface Props {
  tenantSlug: string;
  zonaHoraria: string;
  services: WizardService[];
  barbers: WizardBarber[];
  whatsapp: string;
}

const LABELS = ["Servicio", "Barbero", "Fecha", "Datos", "Confirmar"];
const TOTAL = 5; // 0..4; 5 = hecho
const peso = (v: number) => "$" + v.toLocaleString("es-CO");

interface DayOption {
  key: string; // YYYY-MM-DD en zona del negocio
  label: string;
}

/** Construye los próximos días hábiles (sin domingos) en la zona del negocio. */
function buildDays(tz: string): DayOption[] {
  const out: DayOption[] = [];
  const now = new Date();
  for (let i = 0; i < 14 && out.length < 8; i++) {
    const d = new Date(now.getTime() + i * 86400000);
    const key = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
    const weekday = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(d);
    if (weekday === "Sun") continue; // domingos cerrado
    let label: string;
    if (i === 0) {
      label = "Hoy";
    } else {
      const parts = new Intl.DateTimeFormat("es-CO", {
        timeZone: tz,
        weekday: "short",
        day: "numeric",
      }).formatToParts(d);
      const wd = parts.find((p) => p.type === "weekday")?.value.replace(".", "") ?? "";
      const dayNum = parts.find((p) => p.type === "day")?.value ?? "";
      label = `${wd} ${dayNum}`;
    }
    out.push({ key, label });
  }
  return out;
}

export default function ReservaWizard({
  tenantSlug,
  zonaHoraria,
  services,
  barbers,
  whatsapp,
}: Props) {
  const [step, setStep] = useState(0);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [barberId, setBarberId] = useState<string | null>(null);
  const [dayKey, setDayKey] = useState<string | null>(null);
  const [slotIso, setSlotIso] = useState<string | null>(null);

  const [slots, setSlots] = useState<string[] | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);

  const [holdToken, setHoldToken] = useState<string | null>(null);
  const [holdVence, setHoldVence] = useState<number | null>(null);
  const [restante, setRestante] = useState<number>(0);

  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [celular, setCelular] = useState("");
  const [correo, setCorreo] = useState("");
  const [codigo, setCodigo] = useState("");
  const [aceptaDatos, setAceptaDatos] = useState(false);
  const [aceptaMarketing, setAceptaMarketing] = useState(false);

  const [codeSent, setCodeSent] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cita, setCita] = useState<{ inicio: string } | null>(null);

  const bookingRef = useRef<HTMLDivElement>(null);
  const tz = zonaHoraria;
  const days = useMemo(() => buildDays(tz), [tz]);

  const service = services.find((s) => s.id === serviceId) ?? null;
  const barber = barbers.find((b) => b.id === barberId) ?? null;
  const elegibles = useMemo(
    () => (serviceId ? barbers.filter((b) => b.serviceIds.includes(serviceId)) : barbers),
    [barbers, serviceId],
  );

  const fmtHora = useCallback(
    (iso: string) =>
      new Intl.DateTimeFormat("es-CO", {
        timeZone: tz,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date(iso)),
    [tz],
  );
  const fmtFechaLarga = useCallback(
    (iso: string) =>
      new Intl.DateTimeFormat("es-CO", {
        timeZone: tz,
        weekday: "long",
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date(iso)),
    [tz],
  );

  // Cuenta regresiva del apartado (10 min).
  useEffect(() => {
    if (!holdVence) return;
    const tick = () => setRestante(Math.max(0, Math.round((holdVence - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [holdVence]);

  const scrollToTop = useCallback(() => {
    bookingRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  // Trae disponibilidad al elegir día (o al llegar al paso de fecha con día ya puesto).
  useEffect(() => {
    if (step !== 2 || !dayKey || !barberId || !serviceId) return;
    let cancelado = false;
    setLoadingSlots(true);
    setSlots(null);
    setError(null);
    const q = new URLSearchParams({
      tenant: tenantSlug,
      barberId,
      serviceId,
      date: dayKey,
    });
    fetch(`/api/reservas/disponibilidad?${q.toString()}`)
      .then((r) => r.json())
      .then((data: { slots?: string[]; error?: string }) => {
        if (cancelado) return;
        if (data.error) setError(data.error);
        setSlots(data.slots ?? []);
      })
      .catch(() => {
        if (!cancelado) setError("No pudimos cargar la disponibilidad. Intenta de nuevo.");
      })
      .finally(() => {
        if (!cancelado) setLoadingSlots(false);
      });
    return () => {
      cancelado = true;
    };
  }, [step, dayKey, barberId, serviceId, tenantSlug]);

  const valid = (): boolean => {
    if (step === 0) return !!serviceId;
    if (step === 1) return !!barberId;
    if (step === 2) return !!dayKey && !!slotIso;
    if (step === 3)
      return (
        nombre.trim().length > 1 &&
        celular.replace(/\D/g, "").length >= 7 &&
        codigo.length >= 4 &&
        aceptaDatos
      );
    return true;
  };

  // Apartar el cupo al pasar de Fecha (2) a Datos (3).
  async function apartar(): Promise<boolean> {
    if (!barberId || !serviceId || !slotIso) return false;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/reservas/apartar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenant: tenantSlug, barberId, serviceId, startUtc: slotIso }),
      });
      const data = (await r.json()) as { token?: string; venceEn?: string; error?: string };
      if (!r.ok || !data.token) {
        setError(data.error ?? "La hora ya no está disponible. Elige otra.");
        setSlotIso(null);
        setStep(2);
        return false;
      }
      setHoldToken(data.token);
      setHoldVence(data.venceEn ? new Date(data.venceEn).getTime() : Date.now() + 10 * 60000);
      return true;
    } catch {
      setError("No pudimos apartar la hora. Intenta de nuevo.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function enviarCodigo() {
    const tel = celular.replace(/\D/g, "");
    if (tel.length < 7) {
      setError("Escribe un celular válido antes de pedir el código.");
      return;
    }
    setSendingCode(true);
    setError(null);
    try {
      const r = await fetch("/api/reservas/verificacion", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenant: tenantSlug, celular: tel }),
      });
      const data = (await r.json()) as { enviado?: boolean; devCode?: string; error?: string };
      if (!r.ok) {
        setError(data.error ?? "No pudimos enviar el código.");
        return;
      }
      setCodeSent(true);
      if (data.devCode) setDevCode(data.devCode);
    } catch {
      setError("No pudimos enviar el código. Intenta de nuevo.");
    } finally {
      setSendingCode(false);
    }
  }

  async function confirmar() {
    if (!barberId || !serviceId || !slotIso) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/reservas/confirmar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenant: tenantSlug,
          barberId,
          serviceId,
          startUtc: slotIso,
          holdToken,
          celular: celular.replace(/\D/g, ""),
          codigo,
          cliente: {
            nombre: nombre.trim(),
            apellido: apellido.trim(),
            correo: correo.trim() || undefined,
            aceptaDatos,
            aceptaMarketing,
          },
        }),
      });
      const data = (await r.json()) as { inicio?: string; error?: string };
      if (!r.ok || !data.inicio) {
        // Código malo (400) o cupo perdido entre apartar y confirmar (409).
        setError(data.error ?? "No pudimos confirmar la cita.");
        return;
      }
      setCita({ inicio: data.inicio });
      setStep(TOTAL);
    } catch {
      setError("No pudimos confirmar la cita. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  async function onNext() {
    if (!valid() || busy) return;
    if (step === 2) {
      const ok = await apartar();
      if (!ok) return;
      setStep(3);
      scrollToTop();
      return;
    }
    if (step === 4) {
      await confirmar();
      scrollToTop();
      return;
    }
    setStep((s) => Math.min(TOTAL, s + 1));
    scrollToTop();
  }
  function onBack() {
    if (step === 0) return;
    setError(null);
    setStep((s) => s - 1);
    scrollToTop();
  }

  const mmss = `${Math.floor(restante / 60)}:${String(restante % 60).padStart(2, "0")}`;

  return (
    <div className="booking reveal" ref={bookingRef}>
      <div className="booking-head">
        <div className="steps">
          {LABELS.map((l, i) => (
            <span key={l} className={`st ${i === step ? "on" : ""} ${i < step ? "done" : ""}`}>
              <i>0{i + 1}</i>
              {l}
            </span>
          ))}
        </div>
      </div>

      <div className="booking-body" aria-live="polite">
        {error && (
          <div className="slide" style={{ paddingBottom: 0 }}>
            <p className="alert" role="alert">
              {error}
            </p>
          </div>
        )}

        {step === 0 && (
          <div className="slide">
            <h3>Elige el servicio</h3>
            <p className="sub">¿Qué te hacemos hoy?</p>
            <div className="opts">
              {services.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`opt ${serviceId === s.id ? "sel" : ""}`}
                  aria-pressed={serviceId === s.id}
                  onClick={() => {
                    setServiceId(s.id);
                    if (
                      barberId &&
                      !barbers.find((b) => b.id === barberId)?.serviceIds.includes(s.id)
                    ) {
                      setBarberId(null);
                    }
                  }}
                >
                  {s.img ? <img src={s.img} alt="" /> : <span className="ot-noimg" aria-hidden />}
                  <div className="ot">
                    <b>{s.nombre}</b>
                    <span>{s.duracionMin} min</span>
                  </div>
                  <div className="op">{peso(s.precio)}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="slide">
            <h3>Elige tu barbero</h3>
            <p className="sub">Con quién quieres sentarte.</p>
            <div className="opts two">
              {elegibles.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className={`opt ${barberId === b.id ? "sel" : ""}`}
                  aria-pressed={barberId === b.id}
                  onClick={() => setBarberId(b.id)}
                >
                  {b.img ? <img src={b.img} alt="" /> : <div className="mono">{b.mono}</div>}
                  <div className="ot">
                    <b>{b.nombre}</b>
                    <span>{b.rol}</span>
                  </div>
                  <div className="mk" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="slide">
            <h3>Fecha y hora</h3>
            <p className="sub">Disponibilidad real de {barber?.nombre ?? "tu barbero"}.</p>
            <div className="field">
              <label>Día</label>
              <div className="chips">
                {days.map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    className={`chip ${dayKey === d.key ? "sel" : ""}`}
                    aria-pressed={dayKey === d.key}
                    onClick={() => {
                      setDayKey(d.key);
                      setSlotIso(null);
                    }}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <label>Hora</label>
              {!dayKey ? (
                <p className="hint">Elige primero un día.</p>
              ) : loadingSlots ? (
                <div className="skeleton" aria-label="Cargando horas">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <span key={i} />
                  ))}
                </div>
              ) : slots && slots.length > 0 ? (
                <div className="chips">
                  {slots.map((iso) => (
                    <button
                      key={iso}
                      type="button"
                      className={`chip ${slotIso === iso ? "sel" : ""}`}
                      aria-pressed={slotIso === iso}
                      onClick={() => setSlotIso(iso)}
                    >
                      {fmtHora(iso)}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="hint">No hay horas libres ese día. Prueba con otro.</p>
              )}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="slide">
            <h3>Tus datos</h3>
            <p className="sub">Confirmamos tu cita por WhatsApp.</p>
            <div className="field">
              <label htmlFor="f-name">Nombre</label>
              <input
                id="f-name"
                type="text"
                autoComplete="given-name"
                placeholder="Tu nombre"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="f-ape">Apellido</label>
              <input
                id="f-ape"
                type="text"
                autoComplete="family-name"
                placeholder="Tu apellido"
                value={apellido}
                onChange={(e) => setApellido(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="f-phone">Celular</label>
              <div className="row2">
                <input
                  id="f-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="300 123 4567"
                  value={celular}
                  onChange={(e) => setCelular(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={enviarCodigo}
                  disabled={sendingCode || celular.replace(/\D/g, "").length < 7}
                >
                  {sendingCode ? "Enviando…" : codeSent ? "Reenviar" : "Enviar código"}
                </button>
              </div>
            </div>
            <p className="hint">
              {codeSent ? (
                <>
                  Código enviado a <b>{celular}</b>.
                  {devCode && (
                    <>
                      {" "}
                      Código de prueba: <b>{devCode}</b>.
                    </>
                  )}
                </>
              ) : (
                <>
                  Te enviamos un <b>código de 6 dígitos</b> para verificar el número.
                </>
              )}
            </p>
            <div className="field">
              <label htmlFor="f-code">Código de verificación</label>
              <input
                id="f-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="------"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
              />
            </div>
            <div className="field">
              <label htmlFor="f-mail">Correo (opcional)</label>
              <input
                id="f-mail"
                type="email"
                autoComplete="email"
                placeholder="tucorreo@ejemplo.com"
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
              />
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={aceptaDatos}
                onChange={(e) => setAceptaDatos(e.target.checked)}
              />
              <span>
                Autorizo el tratamiento de mis datos personales para gestionar la reserva, conforme
                a la política de privacidad (Ley 1581 de 2012).
              </span>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={aceptaMarketing}
                onChange={(e) => setAceptaMarketing(e.target.checked)}
              />
              <span>Quiero recibir promociones y recordatorios por WhatsApp (opcional).</span>
            </label>
          </div>
        )}

        {step === 4 && (
          <div className="slide">
            <h3>Confirma</h3>
            <p className="sub">Revisa antes de confirmar.</p>
            <div className="resume">
              <div>
                <span>Servicio</span>
                <span>{service?.nombre ?? "—"}</span>
              </div>
              <div>
                <span>Barbero</span>
                <span>{barber?.nombre ?? "—"}</span>
              </div>
              <div>
                <span>Cuándo</span>
                <span>{slotIso ? fmtFechaLarga(slotIso) : "—"}</span>
              </div>
              <div>
                <span>Cliente</span>
                <span>
                  {nombre} {apellido}
                </span>
              </div>
              <div className="tot">
                <span>Total</span>
                <span>{service ? peso(service.precio) : "—"}</span>
              </div>
            </div>
            <p className="hint">
              {restante > 0 ? (
                <>
                  Cupo apartado. Lo mantenemos <span className="countdown">{mmss}</span> mientras
                  confirmas.
                </>
              ) : (
                <>El apartado venció. Si la hora sigue libre, igual la confirmamos.</>
              )}
            </p>
          </div>
        )}

        {step === TOTAL && (
          <div className="done">
            <div className="stamp" aria-hidden="true" />
            <h3>Cita confirmada</h3>
            <p className="muted">
              Te esperamos, {nombre || "crack"}. {cita ? fmtFechaLarga(cita.inicio) : ""} con{" "}
              {barber?.nombre ?? "tu barbero"}.
            </p>
            <p className="muted" style={{ marginTop: 10 }}>
              Te llegará la confirmación por WhatsApp.
            </p>
            <div style={{ marginTop: 24 }}>
              <a
                className="btn btn-primary"
                href={`https://wa.me/${whatsapp}`}
                target="_blank"
                rel="noopener"
              >
                Escríbenos por WhatsApp
              </a>
            </div>
          </div>
        )}
      </div>

      {step < TOTAL && (
        <div className="booking-foot">
          <button type="button" className="btn btn-ghost" onClick={onBack} disabled={step === 0}>
            Atrás
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onNext}
            disabled={!valid() || busy}
          >
            {busy ? "Un momento…" : step === 4 ? "Confirmar cita" : "Continuar"}
          </button>
        </div>
      )}
    </div>
  );
}
