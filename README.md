# BarberIA · BarberiaUno - Towers

Plataforma multi-barbería: agendamiento por WhatsApp con IA, web de reservas con SEO local y panel de gestión.

- Documento maestro: [docs/PROYECTO.md](docs/PROYECTO.md)
- Diagramas: [docs/diagramas/](docs/diagramas/) (abre `diagramas.html` en el navegador)
- Primer mensaje para Claude Code: [PROMPT-CLAUDE-CODE.md](PROMPT-CLAUDE-CODE.md)

## Estructura

```
apps/web               Next.js: sitio público, panel, API, webhook de WhatsApp y Flows
apps/worker            Node.js + pg-boss: agente IA, recordatorios, reportes, cron
packages/core          Reglas de negocio puras con tests
packages/db            Prisma, migraciones, seed
packages/integrations  WhatsApp, Claude, correo, push, PDF, Excel, gráficas
packages/jobs          Definición de trabajos de pg-boss
packages/config        tsconfig, eslint y prettier compartidos
infra/                 Docker Compose, Caddy, backups, plantillas de WhatsApp
.github/workflows/     CI/CD
docs/                  PROYECTO.md y diagramas
```

Las carpetas vacías tienen un `.gitkeep` para que git las guarde; se pueden borrar cuando tengan contenido.
