import { getTenantPublicConfig } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

import { TenantConfigForm } from "../_components/TenantConfigForm";
import { updateMyBrandingAction, updateMySiteAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function ConfiguracionPage() {
  const session = await getPanelSession();
  if (!session) return null;
  if (session.role !== "ADMIN" || !session.tenantId) {
    return <p className="staff-empty">Esta sección es para el administrador de la barbería.</p>;
  }

  const config = await getTenantPublicConfig(prisma, session.tenantId);
  if (!config) {
    return <p className="staff-empty">No se encontró la configuración de la barbería.</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="staff-title" style={{ margin: 0 }}>
          Configuración del sitio
        </h1>
        <p className="staff-muted" style={{ fontSize: 13 }}>
          Marca y contenido de tu página pública. Los cambios se ven en el sitio al guardar.
        </p>
      </div>
      <TenantConfigForm
        config={config}
        saveBranding={updateMyBrandingAction}
        saveSite={updateMySiteAction}
      />
    </div>
  );
}
