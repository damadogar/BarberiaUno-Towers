# Prompt de arranque para Claude Code

Antes de pegarlo:

1. Abre una terminal en la carpeta del proyecto (`BarberiaUno - Towers`) y corre `git init`, luego `git add .` y `git commit -m "docs: project spec and structure"`.
2. Abre Claude Code en esa misma carpeta y pega el bloque de abajo.

La carpeta ya trae `docs/PROYECTO.md`, `docs/diagramas/`, las carpetas vacías de la estructura (sección 8.7), `.gitignore`, `.gitattributes` y `.editorconfig`.

---

```text
Vas a construir conmigo una plataforma SaaS multi-barbería: agendamiento por WhatsApp con IA, web de reservas con SEO local y panel de gestión (agenda, barberos, clientes, fidelización, reportes, comisiones, ranking y módulos Premium con IA).

Lee completo docs/PROYECTO.md y los diagramas en docs/diagramas/ antes de escribir código. Ese documento es la fuente de verdad. Si algo del documento es contradictorio, ambiguo o te parece una mala decisión técnica, dímelo y pregúntame antes de seguir; no lo resuelvas por tu cuenta.

Reglas de trabajo:
- Habla conmigo en español. Código, nombres de variables y commits en inglés; textos visibles para el usuario en español de Colombia.
- Trabaja por etapas (sección 12). Ahora solo haremos la Etapa 0 y, cuando yo la apruebe, la Etapa 1. No adelantes etapas.
- Al empezar cada etapa, muéstrame un plan corto (archivos, decisiones, comandos) y espera mi visto bueno.
- Usa las versiones de la sección 8.4. Si al instalar alguna ya no es la estable o choca con otra, dímelo antes de cambiarla.
- Respeta los principios de la sección 8.5: sin n8n ni orquestadores externos, la lógica vive en packages/core, colas y cron con pg-boss en el mismo PostgreSQL, multi-tenant con tenant_id obligatorio, integraciones detrás de interfaces, idempotencia en webhooks y trabajos.
- No agregues servicios ni APIs externas fuera de las de la sección 8.2 sin preguntarme.
- La lógica de negocio (disponibilidad, apartado de horas, recordatorios, comisiones, fidelización, cumpleaños) va en packages/core como funciones puras con tests unitarios. Zona horaria America/Bogota, guardado en UTC.
- Nada de secretos en el repo: usa .env.example documentado.
- Haz commits pequeños con mensajes claros al terminar cada parte que funcione.
- Al terminar cada etapa: corre lint, typecheck y tests, y dame un resumen de qué quedó, cómo probarlo y qué queda pendiente.

Etapa 0, Fundaciones:
1. Monorepo con pnpm workspaces, Turborepo y la estructura de la sección 8.7 (apps/web, apps/worker, packages/core, db, integrations, jobs, config).
2. docker-compose.dev.yml con PostgreSQL 18 para desarrollo local, y el worker arrancando pg-boss con un trabajo de prueba y una tarea cron de prueba.
3. Esquema Prisma con las tablas de la sección 9, migración inicial y seed con una barbería demo: 5 barberos (4 fijos, 1 de turnos variables), servicios Barba, Corte + Barba, Corte y Mascarilla, horarios de lunes a sábado y 20 clientes de prueba.
4. App Next.js con Tailwind y shadcn/ui, autenticación de personal con Better Auth y los roles de la sección 3.
5. Resolución del tenant por dominio o subdominio y una capa de acceso a datos que exige tenant_id, con tests que prueben que una barbería no puede leer datos de otra.
6. Feature flags por barbería (tabla tenant_features) y un helper para consultarlos. Suscripciones (sección 2): el superadmin asigna plan y estado a cada barbería, y el estado suspendida desactiva los módulos del plan.
7. CLAUDE.md en la raíz con: resumen del proyecto, comandos (dev, test, lint, migraciones, seed), convenciones y la regla de leer docs/PROYECTO.md.
8. README con cómo levantar todo en local.

Criterio de terminado de la Etapa 0: puedo levantar todo con un comando (web + worker + base de datos), entrar al panel con un usuario de cada rol de la barbería demo, y los tests de aislamiento entre barberías pasan.

Empieza leyendo los documentos y dame: (a) un resumen de 10 líneas de lo que entendiste, (b) las dudas o riesgos que veas, y (c) el plan de la Etapa 0.
```
