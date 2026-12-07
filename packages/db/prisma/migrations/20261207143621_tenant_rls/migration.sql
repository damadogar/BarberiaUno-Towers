-- Row Level Security multi-tenant (ADR-0002, defensa en profundidad).
--
-- La RLS SOLO aplica a roles que no la saltan. El dueño (barberia) es superusuario y la omite
-- a propósito: se usa para migraciones, pg-boss y tareas de plataforma. Las consultas de un
-- tenant pasan por `createTenantClient`, que dentro de cada transacción hace
-- `SET LOCAL ROLE barberia_app` + fija `app.current_tenant_id`, de modo que la política filtra.

-- 1) Rol de aplicación sin login y sin bypass de RLS.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'barberia_app') THEN
    CREATE ROLE barberia_app NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;

-- 2) El dueño debe poder cambiar a ese rol (SET ROLE) dentro de la transacción de cada consulta.
GRANT barberia_app TO CURRENT_USER;

-- 3) Permisos de datos para el rol de aplicación (la RLS hace el filtrado por tenant).
GRANT USAGE ON SCHEMA public TO barberia_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO barberia_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO barberia_app;
ALTER DEFAULT PRIVILEGES FOR ROLE CURRENT_USER IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO barberia_app;
ALTER DEFAULT PRIVILEGES FOR ROLE CURRENT_USER IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO barberia_app;

-- 4) Política de aislamiento en toda tabla con columna tenantId.
DO $$
DECLARE
  t text;
  tablas text[] := ARRAY[
    'TenantFeature','Subscription','SubscriptionPayment','User','Barber','BarberSchedule',
    'ScheduleException','Service','BarberService','Customer','Appointment','SlotHold',
    'ServiceClosure','Reminder','Rating','LoyaltyEvent','Conversation','MessageLog',
    'StyleCatalog','StyleAnalysis','PushSubscription','UsageCost','ReportSchedule',
    'DailyStat','Consent','AuditLog'
  ];
BEGIN
  FOREACH t IN ARRAY tablas LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I '
      'USING ("tenantId" = current_setting(''app.current_tenant_id'', true)) '
      'WITH CHECK ("tenantId" = current_setting(''app.current_tenant_id'', true))',
      t
    );
  END LOOP;
END
$$;

-- 5) La tabla Tenant se aísla por su propia clave (id = tenant actual).
ALTER TABLE "Tenant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Tenant" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON "Tenant";
CREATE POLICY tenant_isolation ON "Tenant"
  USING ("id" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("id" = current_setting('app.current_tenant_id', true));
