-- CreateTable
CREATE TABLE "PhoneVerification" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "celular" TEXT NOT NULL,
    "codigoHash" TEXT NOT NULL,
    "expiraEn" TIMESTAMPTZ(3) NOT NULL,
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "consumido" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PhoneVerification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PhoneVerification_tenantId_celular_idx" ON "PhoneVerification"("tenantId", "celular");

-- CreateIndex
CREATE INDEX "PhoneVerification_expiraEn_idx" ON "PhoneVerification"("expiraEn");

-- AddForeignKey
ALTER TABLE "PhoneVerification" ADD CONSTRAINT "PhoneVerification_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security multi-tenant para la tabla nueva (ADR-0002, mismo patrón que tenant_rls).
GRANT SELECT, INSERT, UPDATE, DELETE ON "PhoneVerification" TO barberia_app;
ALTER TABLE "PhoneVerification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PhoneVerification" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON "PhoneVerification";
CREATE POLICY tenant_isolation ON "PhoneVerification"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
