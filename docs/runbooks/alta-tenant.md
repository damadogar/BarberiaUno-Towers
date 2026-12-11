# Runbook — Alta de una barbería nueva (tenant)

Procedimiento operativo para dar de alta un cliente (una barbería o peluquería) en la plataforma.
Hoy todo el flujo "1–5" se hace **desde el panel SUPERADMIN** (sin tocar la base a mano); los pasos
6–7 (DNS y verificación por host) aplican cuando exista el despliegue (Etapa 7).

> Contexto: multi-tenant por columna + RLS (ver [ADR-0002](../adr/0002-estrategia-multi-tenant.md)) y
> aislamiento operacional (ver [ADR-0003](../adr/0003-aislamiento-operacional-multitenant.md)).
> Identidad del personal: ver [ADR-0004](../adr/0004-identidad-del-personal-multi-tenant.md).

## Requisitos previos

- Tener una cuenta **SUPERADMIN** activa (entra por el **host de plataforma**, p. ej.
  `app.tudominio.com`; en dev, `app.localhost:3000`).
- Datos del cliente: nombre comercial, **vertical** (barbería / peluquería), plan contratado, correo
  del administrador inicial, y —si tiene— su **dominio propio**.

## Pasos

### 1. Crear el tenant

`Panel SUPERADMIN → Barberías → Nueva barbería`.

- **Nombre comercial** (es el que verá el personal en el panel; el wordmark del sitio se ajusta
  luego en el contenido de marca).
- **Slug**: se autogenera del nombre; debe ser único y **no puede ser un slug reservado**
  (`app`, `www`, `admin`, `api`, `static`, etc. — el sistema los rechaza; ver MT-7.1).
- **Vertical** (barbería / peluquería): siembra la **plantilla base** (marca + textos por defecto) y
  un **catálogo de ejemplo editable** (servicios + profesionales con horario L–S) acorde al vertical.
- **Plan**, **valor mensual**, **día de corte**, **zona horaria** (por defecto `America/Bogota`).
- El tenant nace **`activo = true`** (servible).

> Al crear el tenant se crea también su **suscripción ACTIVA** (paso 2 integrado). El estado
> `activo` es el corte duro de plataforma; la **suscripción** controla qué módulos están disponibles
> (ver regla D-3 del plan y ADR-0002).

### 2. Suscripción

Queda **ACTIVA** al crear. Para cambiarla: `Barberías → (barbería) → Plan y suscripción`
(plan, estado `Activa/En mora/Suspendida`, valor, día de corte).

### 3. Cargar marca y contenido del sitio

`Barberías → (barbería) → Configuración de marca y sitio` (o el ADMIN del cliente, desde su propio
`Panel → Configuración`):

- **Marca**: nombre de marca (wordmark), colores (hex), tipografías (de la allowlist), logo (URL).
- **Contenido**: titular/subtítulo del héroe, textos, dirección, **WhatsApp (E.164)**, horarios,
  imágenes (héroe, galería, fachada, OG) y SEO (título/descripción).

> Entra todo saneado (anti-XSS/CSS-injection) por la capa `@barberia/core`. Si no se cargan
> imágenes, el sitio degrada a color de marca con placeholders.

### 4. Catálogo (servicios, barberos, horarios)

La plantilla del paso 1 ya dejó un catálogo de ejemplo. Ajustar con datos reales:

- `Panel ADMIN → Barberos`: alta/edición, comisión base, servicios que hace (con override de % por
  servicio) y **horario semanal**.
- Servicios (precio, duración, descripción corta, imagen) según el catálogo del negocio.

### 5. Crear el usuario administrador inicial

`Barberías → (barbería) → Acceso y usuarios → Invitar administrador` (nombre + correo).

- Se envía una **invitación por correo** (enlace de un solo uso, caduca en 72 h). En dev el correo es
  **simulado**: se muestra el **enlace copiable** para compartirlo manualmente.
- El administrador abre el enlace, **crea su propia contraseña** y ya puede entrar por el host de su
  barbería.
- Luego, el ADMIN da de alta al **resto del personal** (asesores/barberos) desde `Panel → Usuarios`,
  con **contraseña temporal** que el sistema muestra una vez y la persona cambia al primer ingreso.

> Claude/el operador **nunca fija ni ve contraseñas**: las teclea el usuario. Ver
> [ADR-0004](../adr/0004-identidad-del-personal-multi-tenant.md).

### 6. DNS y despliegue (Etapa 7, cuando exista)

- Si el cliente usa **subdominio** de la plataforma: apuntar `clientela.tudominio.com` al balanceador.
- Si usa **dominio propio**: registrar el dominio en el tenant (paso 3) y apuntar su DNS +
  certificado (Caddy/!).
- El **personal** entra por `…/login` en el **mismo host** del sitio de su barbería (cookie
  host-only; ver MT-4). El SUPERADMIN solo por el host de plataforma.

### 7. Verificación de aceptación

- [ ] El **sitio público** del host del cliente carga con **su** marca (colores, wordmark, textos).
- [ ] El **personal** entra por `…/login` del host del cliente y ve **solo** su barbería.
- [ ] Un usuario del cliente abierto en el host de **otra** barbería → se cierra sesión con aviso
      (MT-4).
- [ ] La **API** de reservas responde **404** si se pide con el host de otro tenant (MT-1/MT-5).
- [ ] Apagar `activo` → el sitio responde "no disponible" (datos intactos); reactivar.

## Baja / suspensión

- **Suspender cobro**: `Plan y suscripción → Estado: Suspendida` (desactiva módulos; el sitio público
  sigue arriba por ser venta inicial — regla D-3).
- **Apagar del todo** (corte duro): `Estado de la barbería → Apagar` (sitio + reservas dejan de
  responder; se conservan todos los datos).
- **Borrado definitivo / export de datos** (Ley 1581): pendiente de MT-7.8 (diseño + stub de
  export/purge por tenant cubriendo todas las tablas con PII).
