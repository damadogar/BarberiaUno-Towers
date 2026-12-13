-- CreateTable
CREATE TABLE "TenantSecret" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "clave" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TenantSecret_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TenantSecret_tenantId_idx" ON "TenantSecret"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "TenantSecret_tenantId_clave_key" ON "TenantSecret"("tenantId", "clave");

-- AddForeignKey
ALTER TABLE "TenantSecret" ADD CONSTRAINT "TenantSecret_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security (ADR-0002, DoD de migración): TenantSecret lleva tenantId.
-- El valor va cifrado en reposo; además queda aislado por tenant bajo el rol barberia_app.
ALTER TABLE "TenantSecret" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantSecret" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON "TenantSecret";
CREATE POLICY tenant_isolation ON "TenantSecret"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "TenantSecret" TO barberia_app;
