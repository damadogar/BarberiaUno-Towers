"use client";

import {
  FEATURES,
  PLAN_IDS,
  SUBSCRIPTION_STATUS_IDS,
  type Feature,
  type PlanId,
  type SubscriptionStatusId,
} from "@barberia/core";
import type { TenantBranding, TenantPublicConfig, TenantSiteContent } from "@barberia/core";
import type { TenantDetail, TenantFeatureState } from "@barberia/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, Card, CardContent, CardHeader, CardTitle, Input } from "@/components/ui";

import {
  setTenantActivoAction,
  setTenantFeatureOverrideAction,
  updateTenantBasicsAction,
  updateTenantBrandingAction,
  updateTenantSiteAction,
  updateTenantSubscriptionAction,
} from "../../actions";
import { ESTADO_LABEL, EstadoBadge, PLAN_LABEL } from "../../_components/BarberiasPanel";
import { TenantConfigForm } from "../../../_components/TenantConfigForm";

const FEATURE_LABEL: Record<Feature, string> = {
  [FEATURES.WHATSAPP_AGENT]: "Agente de WhatsApp",
  [FEATURES.PUBLIC_WEB]: "Web pública",
  [FEATURES.REMINDERS]: "Recordatorios",
  [FEATURES.AGENDA]: "Agenda",
  [FEATURES.SERVICE_CLOSURE]: "Cierre de servicio",
  [FEATURES.RATINGS]: "Calificaciones",
  [FEATURES.LOYALTY]: "Fidelización",
  [FEATURES.REPORTS_COMMISSIONS_RANKING]: "Reportes y comisiones",
  [FEATURES.STATISTICS]: "Estadísticas",
  [FEATURES.SCHEDULED_REPORTS]: "Reportes programados",
  [FEATURES.STYLE_ADVISOR]: "Asesor de estilo",
  [FEATURES.PREMIUM_IDEAS]: "Ideas premium",
};

const cop = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

export function TenantConfig({
  detail,
  config,
}: {
  detail: TenantDetail;
  config: TenantPublicConfig;
}) {
  const saveBranding = (b: Partial<TenantBranding>) => updateTenantBrandingAction(detail.id, b);
  const saveSite = (s: Partial<TenantSiteContent>) => updateTenantSiteAction(detail.id, s);
  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link className="staff-link" href="/panel/barberias" style={{ fontSize: 13 }}>
          ← Barberías
        </Link>
        <div className="mt-2 flex items-center gap-3">
          <h1 className="staff-title" style={{ margin: 0 }}>
            {detail.nombre}
          </h1>
          {detail.suscripcion && <EstadoBadge estado={detail.suscripcion.estado} />}
        </div>
        <p className="staff-muted" style={{ fontSize: 13 }}>
          {detail.slug}
          {!detail.activo && (
            <span className="staff-chip" style={{ color: "var(--vino)", marginLeft: 10 }}>
              Barbería apagada
            </span>
          )}
        </p>
      </div>

      <EstadoBarberiaCard detail={detail} />
      <SuscripcionCard detail={detail} />
      <ModulosCard detail={detail} />
      <DatosCard detail={detail} />
      <TenantConfigForm config={config} saveBranding={saveBranding} saveSite={saveSite} />
    </div>
  );
}

function Saved({ msg }: { msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null;
  return (
    <span style={{ fontSize: 13, color: msg.ok ? "#3f9d6b" : "var(--vino)" }}>{msg.text}</span>
  );
}

function EstadoBarberiaCard({ detail }: { detail: TenantDetail }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function cambiar(activo: boolean) {
    setMsg(null);
    start(async () => {
      const r = await setTenantActivoAction(detail.id, activo);
      if (r.ok) {
        setMsg({ ok: true, text: activo ? "Barbería activada." : "Barbería apagada." });
        router.refresh();
      } else setMsg({ ok: false, text: r.error });
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Estado de la barbería</CardTitle>
        <span className="staff-chip" style={{ color: detail.activo ? "#3f9d6b" : "var(--vino)" }}>
          {detail.activo ? "Activa" : "Apagada"}
        </span>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="staff-switch"
            data-on={detail.activo ? "true" : "false"}
            aria-pressed={detail.activo}
            disabled={pending}
            onClick={() => cambiar(!detail.activo)}
          >
            <span className="staff-switch__dot" />
          </button>
          <span className="staff-muted" style={{ maxWidth: 520, fontSize: 13 }}>
            Corte duro de plataforma. Si se apaga, el sitio público y las reservas de esta barbería
            dejan de responder (página “no disponible”), pero <strong>se conservan todos los datos</strong>.
            No depende de la suscripción.
          </span>
          <Saved msg={msg} />
        </div>
      </CardContent>
    </Card>
  );
}

function SuscripcionCard({ detail }: { detail: TenantDetail }) {
  const router = useRouter();
  const [plan, setPlan] = useState<PlanId>(detail.plan);
  const [estado, setEstado] = useState<SubscriptionStatusId>(
    detail.suscripcion?.estado ?? "ACTIVA",
  );
  const [valorMensual, setValorMensual] = useState(String(detail.suscripcion?.valorMensual ?? 0));
  const [diaCorte, setDiaCorte] = useState(String(detail.suscripcion?.diaCorte ?? 1));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function guardar() {
    setMsg(null);
    start(async () => {
      const r = await updateTenantSubscriptionAction(detail.id, {
        plan,
        estado,
        valorMensual: Number(valorMensual) || 0,
        diaCorte: Number(diaCorte) || 1,
      });
      if (r.ok) {
        setMsg({ ok: true, text: "Suscripción actualizada." });
        router.refresh();
      } else setMsg({ ok: false, text: r.error });
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Plan y suscripción</CardTitle>
        <span className="staff-muted">{cop.format(Number(valorMensual) || 0)} / mes</span>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-end gap-3">
          <label className="staff-field" style={{ minWidth: 150 }}>
            <span className="staff-label">Plan</span>
            <select
              className="staff-input"
              value={plan}
              onChange={(e) => setPlan(e.target.value as PlanId)}
            >
              {PLAN_IDS.map((p) => (
                <option key={p} value={p}>
                  {PLAN_LABEL[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="staff-field" style={{ minWidth: 170 }}>
            <span className="staff-label">Estado</span>
            <select
              className="staff-input"
              value={estado}
              onChange={(e) => setEstado(e.target.value as SubscriptionStatusId)}
            >
              {SUBSCRIPTION_STATUS_IDS.map((s) => (
                <option key={s} value={s}>
                  {ESTADO_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="staff-field" style={{ minWidth: 150 }}>
            <span className="staff-label">Valor mensual</span>
            <Input
              type="number"
              min={0}
              value={valorMensual}
              onChange={(e) => setValorMensual(e.target.value)}
            />
          </label>
          <label className="staff-field" style={{ minWidth: 110 }}>
            <span className="staff-label">Día de corte</span>
            <Input
              type="number"
              min={1}
              max={28}
              value={diaCorte}
              onChange={(e) => setDiaCorte(e.target.value)}
            />
          </label>
          <Button onClick={guardar} disabled={pending}>
            {pending ? "Guardando…" : "Guardar"}
          </Button>
          <Saved msg={msg} />
        </div>
        {estado === "SUSPENDIDA" && (
          <p className="staff-muted" style={{ marginTop: 12, fontSize: 12, color: "var(--vino)" }}>
            Suscripción suspendida: todos los módulos quedan desactivados (los datos se conservan).
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function ModulosCard({ detail }: { detail: TenantDetail }) {
  const suspendida = detail.suscripcion?.estado === "SUSPENDIDA";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Módulos</CardTitle>
        <span className="staff-muted">
          {detail.features.filter((f) => f.efectivo).length} activos
        </span>
      </CardHeader>
      <table className="staff-table">
        <thead>
          <tr>
            <th>Módulo</th>
            <th>En el plan</th>
            <th>Configuración</th>
            <th>Efectivo</th>
          </tr>
        </thead>
        <tbody>
          {detail.features.map((f) => (
            <FilaModulo key={f.feature} tenantId={detail.id} f={f} suspendida={suspendida} />
          ))}
        </tbody>
      </table>
    </Card>
  );
}

type OverrideValue = "plan" | "on" | "off";

function FilaModulo({
  tenantId,
  f,
  suspendida,
}: {
  tenantId: string;
  f: TenantFeatureState;
  suspendida: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const current: OverrideValue = f.override === null ? "plan" : f.override ? "on" : "off";

  function cambiar(next: OverrideValue) {
    setError(null);
    const value = next === "plan" ? null : next === "on";
    start(async () => {
      const r = await setTenantFeatureOverrideAction(tenantId, f.feature, value);
      if (r.ok) router.refresh();
      else setError(r.error);
    });
  }

  return (
    <tr>
      <td>{FEATURE_LABEL[f.feature]}</td>
      <td>
        <span className="staff-muted">{f.incluidoEnPlan ? "Sí" : "No"}</span>
      </td>
      <td>
        <select
          className="staff-input"
          value={current}
          onChange={(e) => cambiar(e.target.value as OverrideValue)}
          disabled={pending}
          style={{ minWidth: 150 }}
        >
          <option value="plan">Según el plan ({f.incluidoEnPlan ? "activo" : "inactivo"})</option>
          <option value="on">Activar</option>
          <option value="off">Desactivar</option>
        </select>
        {error && <span style={{ color: "var(--vino)", fontSize: 12, marginLeft: 8 }}>{error}</span>}
      </td>
      <td>
        {suspendida ? (
          <span className="staff-chip" style={{ color: "var(--vino)" }}>
            Suspendido
          </span>
        ) : (
          <span className="staff-chip" style={{ color: f.efectivo ? "#3f9d6b" : "var(--ink-3)" }}>
            {f.efectivo ? "Activo" : "Inactivo"}
          </span>
        )}
      </td>
    </tr>
  );
}

function DatosCard({ detail }: { detail: TenantDetail }) {
  const router = useRouter();
  const [nombre, setNombre] = useState(detail.nombre);
  const [zonaHoraria, setZonaHoraria] = useState(detail.zonaHoraria);
  const [dominio, setDominio] = useState(detail.dominio ?? "");
  const [whatsappPhoneId, setWhatsappPhoneId] = useState(detail.whatsappPhoneId ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function guardar() {
    setMsg(null);
    start(async () => {
      const r = await updateTenantBasicsAction(detail.id, {
        nombre,
        zonaHoraria,
        dominio: dominio.trim() ? dominio.trim() : null,
        whatsappPhoneId: whatsappPhoneId.trim() ? whatsappPhoneId.trim() : null,
      });
      if (r.ok) {
        setMsg({ ok: true, text: "Datos actualizados." });
        router.refresh();
      } else setMsg({ ok: false, text: r.error });
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Datos de la barbería</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-end gap-3">
          <label className="staff-field" style={{ minWidth: 220 }}>
            <span className="staff-label">Nombre</span>
            <Input value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </label>
          <label className="staff-field" style={{ minWidth: 180 }}>
            <span className="staff-label">Zona horaria</span>
            <Input value={zonaHoraria} onChange={(e) => setZonaHoraria(e.target.value)} />
          </label>
          <label className="staff-field" style={{ minWidth: 220 }}>
            <span className="staff-label">Dominio propio (opcional)</span>
            <Input
              value={dominio}
              onChange={(e) => setDominio(e.target.value)}
              placeholder="barberiacentro.com"
            />
          </label>
          <label className="staff-field" style={{ minWidth: 200 }}>
            <span className="staff-label">WhatsApp · Phone Number ID</span>
            <Input
              value={whatsappPhoneId}
              onChange={(e) => setWhatsappPhoneId(e.target.value)}
              placeholder="123456789012345"
              inputMode="numeric"
            />
          </label>
          <Button onClick={guardar} disabled={pending}>
            {pending ? "Guardando…" : "Guardar"}
          </Button>
          <Saved msg={msg} />
        </div>
      </CardContent>
    </Card>
  );
}
