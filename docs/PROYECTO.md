# Plataforma para barberías: agendamiento, WhatsApp con IA y gestión

> Nombre provisional del producto: **BarberIA**. Documento maestro del proyecto. Claude Code debe leerlo completo antes de escribir código.
> Versión 1.3 · 2026-12-05 · Autor: DAG

## 1. Objetivo

Construir una plataforma **multi-barbería (SaaS)** que cualquier barbería pueda contratar para:

1. Atender y agendar clientes por **WhatsApp** de forma automática, con un agente de IA y paso a un asesor humano.
2. Tener una **página web propia** con reservas en línea y SEO local.
3. Gestionar el negocio desde un **panel**: agenda, barberos, clientes, fidelización, reportes, comisiones y ranking.
4. Ofrecer servicios **Premium con IA**, empezando por la recomendación de corte y barba según el rostro.

Una sola instalación atiende a muchas barberías. Cada barbería es un _tenant_ con sus datos aislados, su número de WhatsApp, su dominio y su configuración. La primera barbería será un cliente piloto de 5 barberos (4 fijos y 1 de turnos variables).

### Indicadores de éxito del piloto

- 60 % o más de las citas agendadas sin intervención humana.
- Bajar las inasistencias (no-show) frente a la línea base que dé el dueño.
- Más reseñas en Google por mes frente a la línea base.
- El dueño ve ingresos y comisiones del mes sin hacer cuentas a mano.

## 2. Planes (feature flags por barbería)

| Módulo                                           | Básico | Pro       | Premium |
| ------------------------------------------------ | ------ | --------- | ------- |
| Agente de WhatsApp (menú + IA + asesor)          | Sí     | Sí        | Sí      |
| Web pública con reservas y SEO local             | Sí     | Sí        | Sí      |
| Confirmaciones y recordatorios                   | Sí     | Sí        | Sí      |
| Agenda principal con filtros                     | Sí     | Sí        | Sí      |
| Cierre de servicio (cobro y asistencia)          | Sí     | Sí        | Sí      |
| Calificación interna + enlace a reseña de Google | No     | Sí        | Sí      |
| Clientes, fidelización y cumpleaños              | No     | Sí        | Sí      |
| Reportes, comisiones y ranking de barberos       | No     | Sí        | Sí      |
| Estadísticas con gráficas y tablas               | No     | Sí        | Sí      |
| Reportes programados (envío automático)          | No     | Adicional | Sí      |
| Asesor de estilo con IA (rostro y barba)         | No     | No        | Sí      |
| Ideas Premium de la sección 13                   | No     | No        | Sí      |

Cada módulo se activa con un flag en la tabla `tenant_features`. Ningún código debe asumir que un módulo está activo.

**Membresía = suscripción que la barbería le paga a la plataforma (a DAG).** El cliente final nunca paga una membresía. El superadmin registra el plan de cada barbería, su valor, su fecha de corte y su estado (activa, en mora, suspendida). Si una barbería pasa a suspendida, los módulos de su plan se desactivan, pero sus datos se conservan y el agente sigue respondiendo con un mensaje básico de contacto.

## 3. Roles

| Rol                | Quién                        | Qué puede hacer                                                                                                                           |
| ------------------ | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Superadmin         | DAG (dueño de la plataforma) | Crear barberías, activar planes, registrar pagos de la membresía, ver salud del sistema. No ve datos de clientes salvo soporte autorizado |
| Admin              | Dueño de la barbería         | Todo dentro de su barbería: configuración, barberos, precios, reportes con dinero, marcas de cliente fidelizado                           |
| Asesor / recepción | Persona que atiende chats    | Agenda, clientes, chats transferidos, cierre de servicio. No ve reportes de dinero                                                        |
| Barbero            | Cada barbero                 | Su agenda, cerrar sus servicios, sus propias ganancias y calificaciones                                                                   |
| Cliente            | Cliente final                | Agenda por WhatsApp o web. No tiene usuario ni contraseña: se identifica por su celular                                                   |

## 4. Flujo de agendamiento

Diagrama en `diagramas/flujo-agendamiento.mmd` (vista en `diagramas/diagramas.html`).

```mermaid
flowchart TD
    A(["Cliente escribe al WhatsApp de la barbería"]) --> B{"¿Primera vez que escribe?"}
    B -- "Sí" --> B1["Aviso corto de tratamiento de datos + saludo"]
    B -- "No" --> B2["Saludo por su nombre"]
    B1 --> M
    B2 --> M
    M{"Menú principal"}
    M -- "Agendar cita" --> S["Abre el formulario de reserva<br/>dentro del chat"]
    M -- "Ver servicios y precios" --> P["Envía precios y vuelve al menú"] --> M
    M -- "Mis citas" --> MC["Ver, reprogramar o cancelar"]
    M -- "Hablar con un asesor" --> H
    M -- "Texto libre o audio" --> IA["Agente IA interpreta la intención"] --> M

    H{"¿Asesor en horario?"}
    H -- "Sí" --> H1["Notifica al asesor, pausa el bot en ese chat<br/>y el asesor responde"]
    H -- "No" --> H2["Avisa el horario del asesor<br/>y ofrece agendar sola"] --> M

    S --> FL

    subgraph WAF ["Formulario dentro de WhatsApp · WhatsApp Flows"]
        FL["Servicio"] --> FB["Barbero o Me da igual"]
        FB --> FD["Fecha"]
        FD --> FH["Hora libre: queda apartada 10 min"]
        FH --> FN{"¿Cliente ya registrado?"}
        FN -- "No" --> FF["Formulario corto<br/>nombre, apellido, cumpleaños, correo opcional<br/>+ autorización de datos + permiso de promociones"]
        FN -- "Sí" --> FR["Resumen + Confirmar"]
        FF --> W7(["Cita creada"])
        FR --> W7
    end

    S -. "Ver agenda completa" .-> WEB["Web de la barbería<br/>misma API de reservas<br/>también para quien llega desde Google"]
    WEB -.-> W7

    W7 --> C["Confirmación por WhatsApp y correo<br/>servicio, barbero, fecha, hora, precio, ubicación"]
    C --> PR{"¿La barbería tiene plan Premium?"}
    PR -- "Sí" --> F1{"¿Quiere recomendación de corte<br/>según su rostro y barba?"}
    F1 -- "Sí" --> F2["Autoriza uso de foto + envía selfie"]
    F2 --> F3["IA analiza rostro y barba<br/>y elige 3 estilos del catálogo"]
    F3 --> F4["Cliente elige 1 estilo<br/>queda guardado en la cita y la foto se borra"]
    F1 -- "No" --> R
    PR -- "No" --> R
    F4 --> R

    R["Recordatorios según el tiempo que falta<br/>más de 24 h: 24 h y 2 h antes<br/>3 a 24 h: 2 h antes<br/>1 a 3 h: 20 min antes<br/>menos de 1 h: ninguno"]
    R --> R1{"¿Confirma en el recordatorio?"}
    R1 -- "Reprogramar o cancelar" --> MC
    R1 -- "Confirmo o sin respuesta" --> BA["15 min antes: notificación push al barbero<br/>cliente, servicio y estilo elegido"]
    BA --> CI["Cierre del servicio en el panel<br/>asistió o no llegó, valor cobrado, medio de pago"]
    CI -- "No llegó" --> NS["Marca de inasistencia"]
    CI -- "Asistió" --> RV["2 h después: calificación interna<br/>barbero, servicio, herramientas, higiene"]
    RV --> G["Enlace a reseña en Google<br/>se envía a todos, sin filtrar"]
    CI -- "Asistió" --> FI["Suma 1 visita a la fidelización"]
    MC --> M
```

### 4.1 En WhatsApp

1. El cliente escribe al WhatsApp de la barbería, con cualquier mensaje o audio.
2. Si es la primera vez, recibe un aviso corto de tratamiento de datos con enlace a la política. Luego el saludo y el **menú principal** con botones:
   - Agendar cita
   - Ver servicios y precios
   - Mis citas (ver, reprogramar, cancelar)
   - Hablar con un asesor
3. **Hablar con un asesor** está siempre disponible, en el menú y si el cliente lo escribe. Si el asesor está en horario, el sistema lo notifica, pausa el bot en ese chat y el asesor responde. Si no está en horario, el bot dice cuándo vuelve y ofrece agendar sola. El bot se reactiva cuando el asesor cierra el chat o tras 12 horas sin mensajes.
4. Si el cliente escribe texto libre o manda un audio, el agente de IA lo interpreta y lo lleva al paso correcto. Por ejemplo, "corte mañana a las 5 con Carlos" lleva directo al enlace con servicio y barbero precargados.
5. **Agendar cita** abre un **formulario nativo dentro del chat (WhatsApp Flows)**. El cliente no sale de WhatsApp. El Flow consulta la disponibilidad en tiempo real a la API de la app (endpoint de intercambio de datos de Flows) y tiene estas pantallas:
   1. Servicio, con precio y duración.
   2. Barbero, o **Me da igual**, que asigna al barbero con más espacio ese día.
   3. Fecha (selector de calendario, hasta la anticipación máxima que configura la barbería).
   4. Hora libre. Al elegirla queda **apartada 10 minutos** (`slot_holds`).
   5. Solo si es cliente nuevo: el formulario corto (sección 4.4).
   6. Resumen y **Confirmar cita**.
6. En el mismo mensaje hay un botón secundario **Ver agenda completa en la web**, para quien prefiera ver fotos de los barberos o navegar semanas. Abre un **enlace personal** firmado y válido 30 minutos, con el celular ya cargado.

### 4.2 En la web (opcional desde WhatsApp, principal desde Google)

7. La web muestra los servicios y los barberos que los hacen, con foto y calificación.
8. Al elegir barbero se abre su agenda. El cliente filtra por un día o un rango de fechas.
9. Al elegir hora, queda apartada 10 minutos.
10. Si el celular no existe en la barbería, llena el formulario corto. Si ya existe, ve un resumen y **Confirmar cita**.

Si el cliente llega a la web directo desde Google, sin enlace de WhatsApp, la web le pide el celular y le envía un **código de verificación por WhatsApp** antes de confirmar. Así el número siempre es real y queda abierta la conversación para los recordatorios.

El Flow y la web usan **la misma API de reservas**, así que nunca hay dos lógicas de disponibilidad.

### 4.3 Después de reservar

11. **Confirmación** por WhatsApp, y por correo si lo dio: servicio, barbero, fecha, hora, precio y ubicación con enlace a Google Maps.
12. **Premium:** si la barbería tiene el plan, llega la oferta del asesor de estilo (sección 4.6). Es opcional y no bloquea la cita.
13. **Recordatorios** con botones Confirmo / Reprogramar / Cancelar (regla en sección 7.1).
14. **15 minutos antes**, el barbero recibe una notificación push del panel en su celular: cliente, servicio y, si aplica, el estilo elegido con su imagen. Si la barbería lo prefiere, llega por WhatsApp (plantilla de utilidad, con costo).
15. **Cierre del servicio** en el panel: asistió o no llegó, valor cobrado y medio de pago. Sin este paso no hay reportes, comisiones ni fidelización.
16. **2 horas después** del cierre, el cliente recibe la calificación interna (sección 4.7) y después el enlace para dejar reseña en Google.

### 4.4 Formulario de cliente nuevo

| Campo                                         | Obligatorio    | Uso                                                                      |
| --------------------------------------------- | -------------- | ------------------------------------------------------------------------ |
| Nombre                                        | Sí             | Trato personal y agenda del barbero                                      |
| Apellido                                      | Sí             | Distinguir clientes con el mismo nombre                                  |
| Celular                                       | Sí, precargado | Identificador único del cliente dentro de la barbería                    |
| Fecha de nacimiento (día y mes; año opcional) | Sí             | Beneficio de cumpleaños                                                  |
| Correo                                        | No             | Confirmación de respaldo y promociones por correo                        |
| Autorizo el tratamiento de mis datos          | Sí (casilla)   | Ley 1581 de 2012                                                         |
| Acepto recibir promociones por WhatsApp       | No (casilla)   | Meta exige permiso para mensajes de marketing, incluido el de cumpleaños |

No se piden documento ni dirección: no se usan y agregan fricción. Si la barbería emite factura electrónica a nombre del cliente, el documento se pide en el cierre del servicio, solo a quien la pida.

### 4.5 Mis citas, reprogramar, cancelar e inasistencia

- **Reprogramar:** el cliente recibe un enlace a la agenda del mismo barbero con la cita actual marcada. La cita vieja se libera solo cuando confirma la nueva.
- **Cancelar:** se permite hasta N horas antes (configurable, por defecto 2). Después, el bot lo pasa al asesor.
- **Lista de espera:** al liberarse una hora, se ofrece a quienes la pidieron (Premium, sección 13).
- **Inasistencia:** la marca el cierre de servicio. Con X inasistencias (configurable) el cliente queda marcado y, si la barbería lo decide, debe pagar anticipo en la siguiente reserva.

### 4.6 Asesor de estilo con IA (Premium)

1. Después de la confirmación: "¿Quieres que te recomendemos un corte y una barba según tu rostro?" Sí / No.
2. Si dice Sí, autoriza el uso de su foto. La imagen del rostro es un **dato sensible** (Ley 1581), así que el permiso es aparte y explícito.
3. Envía una selfie de frente por WhatsApp. Opcional: una de perfil.
4. Un modelo de visión (Claude Sonnet 5.5) devuelve un JSON con forma del rostro, tipo de cabello, densidad y forma de la barba, entradas y frente. **No** son medidas exactas en milímetros; son una clasificación.
5. El sistema cruza ese JSON con el **catálogo de estilos de la barbería** (cada estilo etiquetado por formas de rostro y tipo de cabello) y elige 3.
6. El cliente recibe las 3 opciones con imagen de referencia. Opcional: una API de prueba virtual genera la foto del cliente con cada corte (interfaz `StylePreviewProvider` intercambiable).
7. El estilo elegido queda en la cita. La foto se borra al terminar el análisis; solo se guarda el JSON.

### 4.7 Calificación y reseñas

- La calificación interna pide de 1 a 5: barbero, servicio, herramientas e higiene, más un comentario opcional. Alimenta el ranking y alerta al dueño si hay una nota de 2 o menos.
- Luego se envía **a todos** el enlace directo para escribir reseña en Google. Google prohíbe pedir reseña solo a los clientes contentos (_review gating_), así que el enlace no depende de la nota.
- No existe una API para publicar reseñas en Google a nombre del cliente. La conexión con Google es el enlace y, opcionalmente, leer las reseñas de la ficha para mostrarlas en la web.

## 5. Página web pública y SEO local

Cada barbería tiene su sitio en su propio dominio, generado desde **una sola plantilla** con su marca (logo, colores, fotos y textos). El admin edita el contenido desde el panel (sección 6.8), sin tocar código. La web cumple dos trabajos: que la encuentren en Google y que reserven en pocos toques.

### 5.1 Páginas

| Página                     | Contenido                                                                                                              | Búsqueda objetivo                                           |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Inicio                     | Propuesta, fotos reales, botones **Reservar** y **Escribir por WhatsApp**, calificación promedio, horarios y ubicación | barbería en [barrio/ciudad]                                 |
| Servicios                  | Cada servicio con precio, duración y botón Reservar                                                                    | corte de cabello hombre [ciudad], arreglo de barba [ciudad] |
| Barberos                   | Foto, especialidades, calificación interna y botón **Reservar con él**                                                 | (marca y confianza)                                         |
| Galería                    | Trabajos recientes, subidos desde el panel, con enlace a Instagram                                                     | fade, degradado, diseños [ciudad]                           |
| Reservar                   | Flujo de reserva de la sección 4.2                                                                                     | reservar cita barbería [ciudad]                             |
| Asesor de estilo (Premium) | Explicación y botón para hacer el análisis de rostro y barba desde la web, al reservar                                 | corte según forma de la cara                                |
| Ubicación y contacto       | Dirección, mapa (enlace o mapa incrustado sin API), horario, WhatsApp                                                  | barbería cerca de mí                                        |
| Política de datos          | Política de tratamiento de datos versionada (sección 10)                                                               |                                                             |

### 5.2 SEO local

1. **Render en servidor** con Next.js: cada página llega a Google con su contenido completo, título y descripción propios por barbería.
2. **Datos estructurados** JSON-LD tipo `HairSalon` (schema.org) con nombre, dirección, teléfono, horario, servicios con precio y calificación.
3. **`sitemap.xml` y `robots.txt` por dominio**, generados automáticamente.
4. **Velocidad:** imágenes optimizadas por Next.js en el mismo servidor, sin servicios externos de imágenes. Meta: Lighthouse 90 o más en móvil.
5. **Google Business Profile** completo, con el botón Reservar apuntando a la web. Es configuración del dueño, con una guía paso a paso en el panel.
6. **Mismos datos en todas partes:** nombre, dirección y teléfono idénticos en la web, Google, Instagram y Facebook. El panel los toma de una sola configuración.
7. **Reseñas:** el pedido automático de reseña en Google después de cada servicio (sección 4.7) es lo que más mueve la posición en Maps.
8. **Etiquetas para compartir** (Open Graph) para que el enlace se vea bien en WhatsApp e Instagram.

### 5.3 Dominio

Cada barbería usa su dominio (por ejemplo `nombrebarberia.com` o `.co`), a nombre del dueño. Mientras lo compra, funciona en un subdominio de la plataforma (`nombre.tudominio.com`). Caddy emite el certificado HTTPS automáticamente cuando el dominio apunta al VPS.

## 6. Módulos del panel

### 6.1 Agenda principal

- Vista día, semana y lista.
- Filtros: todos los barberos, un barbero, rango de fechas, estado (pendiente, confirmada, atendida, no llegó, cancelada), servicio y origen (WhatsApp, web, asesor, sin cita).
- Crear cita manual y registrar **cliente sin cita** (walk-in), para que entre a reportes y fidelización.
- Bloquear horas: almuerzo, descansos, vacaciones, festivos.
- Cierre de servicio desde la misma cita.

### 6.2 Barberos

- Alta, baja, foto, especialidades, servicios que hace.
- Horario semanal por barbero y excepciones por fecha (para el de turnos variables).
- Porcentaje de comisión por barbero, con opción de porcentaje distinto por servicio.
- Ficha con citas, ingresos generados, comisión ganada y calificación promedio.

### 6.3 Ranking mensual de barberos

- Criterio principal: servicios atendidos en el mes.
- Desempate: calificación promedio y luego menos inasistencias de sus clientes.
- El día 1 de cada mes se cierra el ranking del mes anterior y se envía al dueño por WhatsApp con el ganador.
- Se muestra la calificación al lado del conteo para que el ranking no premie solo la cantidad.

### 6.4 Clientes, fidelización y cumpleaños

- Ficha de cliente: datos, historial de citas, gasto total, barbero preferido, inasistencias, estilo elegido.
- **Cliente desde:** fecha de su primera visita registrada. Para los clientes antiguos, el admin puede marcar "cliente fidelizado" y poner la fecha real de inicio al registrarlos por primera vez. También se pueden importar desde un CSV.
- **Corte gratis por visitas:** cada N servicios atendidos (configurable), el siguiente es gratis. El sistema avisa al cliente cuando lo gana y lo aplica en el cierre.
- **Cumpleaños:** módulo con los clientes que cumplen en los próximos 30 días. Aplica solo a clientes con **1 año o más** desde su "cliente desde". 7 días antes reciben por WhatsApp la felicitación y el enlace para reservar su corte gratis, si aceptaron promociones. El beneficio vale durante el mes de cumpleaños (configurable).
- Mensaje de **te extrañamos** al cliente que supera su frecuencia habitual sin volver.

### 6.5 Reportes

| Reporte    | Contenido                                                                                   | Quién lo ve                         |
| ---------- | ------------------------------------------------------------------------------------------- | ----------------------------------- |
| Ingresos   | Total cobrado por rango de fechas, por medio de pago, por servicio                          | Admin                               |
| Comisiones | Por barbero: servicios, valor cobrado, % de comisión, ganancia del barbero y de la barbería | Admin; cada barbero ve solo la suya |
| Producción | Servicios por barbero y en total por rango de fechas                                        | Admin, asesor                       |
| Clientes   | Nuevos, recurrentes, inasistencias, origen de la reserva                                    | Admin, asesor                       |
| Calidad    | Calificación promedio por barbero y categoría, reseñas pedidas                              | Admin                               |

- Exportar a PDF y Excel.
- Los servicios gratis (cumpleaños o fidelización) se registran con valor 0 y precio de lista aparte, para medir cuánto cuesta el beneficio.

### 6.6 Reportes programados (adicional)

Se envían solo a los usuarios con rol **admin** de la barbería, por correo o WhatsApp. Cada admin elige cuáles recibe y con qué frecuencia. No llevan valores de dinero.

| Reporte               | Frecuencias                         | Contenido                                                                                                                                                                                                                                                                                                                   |
| --------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Servicios totales     | Diaria (opcional), semanal, mensual | Servicios atendidos en el periodo, comparados con el periodo anterior                                                                                                                                                                                                                                                       |
| Servicios por barbero | Diaria (opcional), semanal, mensual | Servicios de cada barbero en el periodo, comparados con el periodo anterior                                                                                                                                                                                                                                                 |
| Crecimiento mensual   | Mensual, el día 1                   | Variación frente al mes anterior y al mismo mes del año anterior: servicios, clientes nuevos, clientes recurrentes, inasistencias, ocupación y calificación. Incluye 2 o 3 gráficas como imagen y un párrafo de lectura generado por IA ("este mes crecieron 12 % los servicios, impulsados por clientes nuevos de Google") |

Envío: una tarea cron del worker genera el reporte a la hora programada (PDF con gráficas, o texto + imagen para WhatsApp) y lo entrega. Los envíos por WhatsApp son plantillas de utilidad que Meta cobra por mensaje; por eso el módulo es adicional.

### 6.7 Estadísticas (gráficas y tablas)

Tablero interactivo en el panel. Filtros comunes: rango de fechas (hoy, semana, mes, trimestre, año, personalizado), barbero, servicio, origen de la reserva, y **comparar con** periodo anterior o mismo periodo del año anterior.

**Indicadores en tarjetas**, cada uno con su variación frente al periodo de comparación:

- Servicios atendidos
- Ingresos y ticket promedio (solo admin)
- Clientes nuevos y recurrentes
- Tasa de inasistencia
- Ocupación (horas reservadas sobre horas disponibles)
- Calificación promedio
- Reseñas pedidas

**Gráficas:**

| Gráfica                            | Tipo                                                                 | Pregunta que responde                          |
| ---------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------- |
| Servicios en el tiempo             | Línea por día, semana o mes, con la línea del periodo de comparación | ¿Estamos creciendo?                            |
| Ingresos en el tiempo (solo admin) | Línea                                                                | ¿Cuánto entra y cómo cambia?                   |
| Servicios por barbero              | Barras horizontales ordenadas                                        | ¿Quién atiende más?                            |
| Mezcla de servicios                | Barras                                                               | ¿Qué se vende más?                             |
| Horas pico                         | Mapa de calor día de la semana × hora                                | ¿Cuándo hace falta más personal o promociones? |
| Ocupación por barbero              | Barras con línea de meta                                             | ¿Quién tiene agenda libre?                     |
| Clientes nuevos vs recurrentes     | Barras apiladas por mes                                              | ¿Retenemos clientes?                           |
| Origen de las reservas             | Barras (WhatsApp, web, asesor, sin cita)                             | ¿De dónde llegan las citas?                    |
| Calificación por categoría         | Barras por barbero y categoría                                       | ¿Dónde mejorar el servicio?                    |

**Tablas:** detalle por barbero (servicios, ocupación, inasistencias, calificación y, solo admin, ingresos y comisión), detalle por servicio y top de clientes por visitas. Todas ordenables y exportables a Excel.

**Permisos:** admin ve todo. Asesor ve todo menos dinero. Barbero ve solo sus propias cifras.

**Rendimiento:** una tabla `daily_stats` con los agregados por barbería, barbero, servicio y día se recalcula cada noche y al cerrar cada servicio. El tablero lee de ahí, no de las citas una por una.

### 6.8 Configuración de la barbería

Nombre, logo, colores, dirección, horario, servicios (precio, duración, barberos que lo hacen), reglas (cancelación, anticipación máxima, N visitas para corte gratis, comisión en cortes gratis, inasistencias para anticipo), horario del asesor, número de WhatsApp, dominio, enlace de reseña de Google, catálogo de estilos (Premium).

## 7. Reglas de negocio

### 7.1 Recordatorios

| Tiempo entre la reserva y la cita | Recordatorios          |
| --------------------------------- | ---------------------- |
| Más de 24 h                       | 24 h antes y 2 h antes |
| Entre 3 y 24 h                    | 2 h antes              |
| Entre 1 y 3 h                     | 20 min antes           |
| Menos de 1 h                      | Solo la confirmación   |

Si el cliente no responde Confirmo al de 24 h, el asesor recibe un aviso para llamarlo o liberar la hora.

### 7.2 Disponibilidad

Hora libre = horario del barbero − excepciones − bloqueos − citas activas − apartados vigentes, en bloques que dependen de la duración del servicio. Todo en hora de Colombia (`America/Bogota`), guardado en UTC.

### 7.3 Comisiones

`ganancia_barbero = valor_cobrado × porcentaje`; `ganancia_barbería = valor_cobrado − ganancia_barbero`. El porcentaje se copia a la cita en el cierre, para que un cambio futuro no altere meses pasados. Las propinas se registran aparte y van 100 % al barbero.

**Comisión en cortes gratis** (cumpleaños o fidelización). Cada barbería elige una regla en su configuración:

| Regla                          | Qué gana el barbero                                      | Quién asume el costo |
| ------------------------------ | -------------------------------------------------------- | -------------------- |
| Comisión sobre precio de lista | `precio_lista × porcentaje`                              | La barbería          |
| Sin comisión                   | 0                                                        | El barbero           |
| Monto fijo                     | Un valor fijo por corte gratis, definido por la barbería | Compartido           |

La regla vigente se copia al cierre del servicio, igual que el porcentaje.

### 7.4 Mensajes de WhatsApp

- Dentro de las 24 h desde el último mensaje del cliente, se responde libre y sin costo de plantilla.
- Fuera de esa ventana solo se envían **plantillas aprobadas** por Meta, que se cobran por mensaje: recordatorios, calificación, cumpleaños, te extrañamos, código de verificación.
- Las plantillas de utilidad enviadas dentro de la ventana de 24 h son gratis. Por eso conviene enviar la confirmación y el ofrecimiento Premium justo después de la reserva.
- Al barbero se le avisa por notificación push del panel, que no cuesta.
- Las de marketing (cumpleaños, te extrañamos, promociones) solo a quien dio permiso.

## 8. Arquitectura y tecnologías

Todo el sistema es **un solo código en TypeScript** que corre en el VPS como dos procesos: `web` (Next.js) y `worker` (Node.js). No hay n8n ni otro orquestador. Las únicas APIs externas son las que se pagan por consumo y no tienen reemplazo razonable: **WhatsApp Cloud API** y **la API de Claude**.

Diagrama en `diagramas/arquitectura.mmd`.

```mermaid
flowchart LR
    subgraph EXT ["Servicios externos: solo los que cobran por consumo"]
        WA["WhatsApp Cloud API · Meta<br/>mensajes y WhatsApp Flows"]
        AI["API de Claude<br/>Haiku 5.5 chat · Sonnet 5.5 visión"]
    end

    subgraph VPS ["VPS Hostinger KVM 2 · Docker Compose"]
        CADDY["Caddy<br/>HTTPS automático y dominio de cada barbería"]
        subgraph APPS ["Mismo código TypeScript · monorepo"]
            WEB["web · Next.js<br/>sitio público, panel, API,<br/>webhook de WhatsApp, endpoint de Flows"]
            WORKER["worker · Node.js + pg-boss<br/>agente IA, recordatorios, reportes,<br/>cumpleaños, estadísticas nocturnas"]
            CORE["packages/core<br/>reglas de negocio"]
        end
        PG[("PostgreSQL 18<br/>datos por barbería + colas de pg-boss")]
        WH["whisper.cpp · opcional<br/>transcribe audios en el servidor"]
        KUMA["Uptime Kuma"]
        BK["Backup diario pg_dump"]
        SMTP["Correo del dominio · SMTP"]
    end

    CLI(["Cliente"]) -- "WhatsApp" --> WA
    CLI -- "navegador" --> CADDY
    STAFF(["Dueño, asesor y barberos<br/>panel instalable con notificaciones push"]) --> CADDY
    CADDY --> WEB
    WA -- "webhook" --> CADDY
    WEB -- "encola el mensaje" --> PG
    WORKER -- "toma trabajos" --> PG
    WEB --> CORE
    WORKER --> CORE
    CORE --> PG
    WORKER -- "envía mensajes" --> WA
    WORKER --> AI
    WORKER --> WH
    WORKER --> SMTP
    KUMA -.-> WEB
    BK -.-> PG
```

### 8.1 Cómo se reemplaza cada tarea que antes iba en n8n

| Tarea                                      | Cómo se hace sin n8n                                                                                                                                          |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recibir mensajes de WhatsApp               | Ruta `POST /api/webhooks/whatsapp` en Next.js. Verifica la firma de Meta, guarda el mensaje, lo encola y responde 200 al instante                             |
| Responder al cliente (menú y agente IA)    | Trabajo `whatsapp.inbound` en el worker. El agente usa el SDK oficial de Anthropic con herramientas que llaman directo a `packages/core`, sin HTTP intermedio |
| Formulario de reserva dentro del chat      | Endpoint de datos de WhatsApp Flows en Next.js (`/api/whatsapp/flows`), cifrado como exige Meta, que usa el mismo motor de disponibilidad que la web          |
| Recordatorios                              | Al confirmar una cita se crean trabajos con hora de ejecución (`startAfter` de pg-boss). Si la cita se cancela o mueve, se cancelan y se crean de nuevo       |
| Calificación después del servicio          | Trabajo programado 2 h después del cierre                                                                                                                     |
| Cumpleaños, te extrañamos, ranking mensual | Tareas cron de pg-boss (por ejemplo cada día a las 8 a. m. hora Bogotá)                                                                                       |
| Reportes programados                       | Tarea cron que genera el PDF o la imagen y la envía por correo o WhatsApp                                                                                     |
| Estadísticas                               | Tarea nocturna que recalcula `daily_stats`, más actualización al cerrar cada servicio                                                                         |
| Limpieza                                   | Tarea cada minuto que libera apartados de hora vencidos                                                                                                       |

**pg-boss** es una librería de colas y tareas programadas que guarda todo en el mismo PostgreSQL. Da reintentos, trabajos con fecha futura, cron y que un trabajo no corra dos veces, sin instalar Redis ni otro servicio. Alternativas descartadas: BullMQ (necesita Redis), Inngest o Trigger.dev (servicios externos o pesados de autoalojar), cron del sistema (sin reintentos ni historial).

### 8.2 Servicios externos y costos

Estimado por barbería al mes, con 1.000 citas, 600 por WhatsApp, 1 USD = COP 4.000.

| Servicio                        | Para qué                                                          | Precio                                                                                                                                                                                                                    | Estimado/mes                         |
| ------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| WhatsApp Cloud API              | Conversación, Flows, plantillas                                   | Mensajes libres y plantillas de utilidad **gratis** dentro de las 24 h del último mensaje del cliente. Fuera de esa ventana, Colombia: utilidad USD 0,00092, autenticación USD 0,00092, marketing USD 0,01438 por mensaje | USD 2 a 5                            |
| Claude Haiku 5.5                | Agente de chat                                                    | USD 0,10 entrada / 0,50 salida por millón de tokens                                                                                                                                                                       | USD 1 a 3                            |
| Claude Sonnet 5.5               | Análisis de rostro y barba (Premium), lectura del informe mensual | USD 2 entrada / 10 salida por millón de tokens; un análisis cuesta del orden de USD 0,01                                                                                                                                  | USD 0,5 a 3                          |
| VPS Hostinger KVM 2             | Todo lo demás                                                     | Fijo, compartido entre barberías. Verificar precio vigente al comprar                                                                                                                                                     | Compartido                           |
| **Total variable por barbería** |                                                                   |                                                                                                                                                                                                                           | **USD 4 a 11** (COP 16.000 a 44.000) |

Opus 5.5 (USD 4 / 20 por millón) no hace falta para este agente: cuesta unas 40 veces más que Haiku para conversaciones simples con herramientas.

### 8.3 Cómo se evitan otras APIs externas

| Necesidad                            | Opción con API externa             | Lo que usamos                                                                                                                                                 | Costo                             |
| ------------------------------------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Avisar al barbero de su próxima cita | Plantilla de WhatsApp (se cobra)   | **Notificaciones push** del panel instalable (PWA) con `web-push` y llaves VAPID propias. WhatsApp queda como opción por barbería                             | Gratis                            |
| Transcribir audios                   | API de transcripción               | **whisper.cpp** en un contenedor del VPS con un modelo pequeño. Primera versión: el bot pide que escriban; el audio se activa en la Etapa 3 si el VPS aguanta | Gratis                            |
| Gráficas en reportes y WhatsApp      | Servicio de renderizado o Chromium | **ECharts** en modo servidor genera SVG, y **resvg** lo convierte a PNG                                                                                       | Gratis                            |
| PDF de reportes                      | Servicio de PDF o Chromium         | **@react-pdf/renderer**                                                                                                                                       | Gratis                            |
| Excel                                | Servicio externo                   | **exceljs**                                                                                                                                                   | Gratis                            |
| Correo                               | Proveedor de correo transaccional  | **Nodemailer** con el SMTP del correo del dominio                                                                                                             | Incluido en el correo del dominio |
| Mapa                                 | Google Maps API                    | Enlace a Google Maps, sin API                                                                                                                                 | Gratis                            |
| Reseñas                              | API de Google Business Profile     | Enlace directo para escribir reseña                                                                                                                           | Gratis                            |
| Monitoreo                            | Servicio de monitoreo              | **Uptime Kuma** en el VPS                                                                                                                                     | Gratis                            |
| Copias de seguridad                  | Almacenamiento externo             | Backups del VPS de Hostinger + `pg_dump` diario. Copia fuera del servidor opcional (Backblaze B2 cuesta centavos)                                             | Gratis o centavos                 |
| Prueba virtual de cortes             | API de generación de imágenes      | Fuera de la primera versión. Se evalúa en la Etapa 6 con su costo por uso                                                                                     | Se decide luego                   |

### 8.4 Librerías y versiones

Versiones estables verificadas en npm y Docker Hub el 2026-12-05. Claude Code debe fijar la versión menor y revisar el changelog antes de subir de versión mayor.

| Área                     | Librería                                   | Versión        | Nota                                                           |
| ------------------------ | ------------------------------------------ | -------------- | -------------------------------------------------------------- |
| Entorno                  | Node.js                                    | 26 LTS         |                                                                |
| Paquetes                 | pnpm                                       | 12.x           | Workspaces                                                     |
| Monorepo                 | Turborepo                                  | 2.11.x         | Caché de build, lint y test                                    |
| Lenguaje                 | TypeScript                                 | **6.0.x**      | No 7.x todavía: typescript-eslint 8.74 solo soporta hasta 6.0  |
| Web                      | Next.js                                    | 16.5.x         | App Router, `output: "standalone"` para Docker                 |
| UI                       | React                                      | 19.3.x         |                                                                |
| Estilos                  | Tailwind CSS                               | 4.3.x          |                                                                |
| Componentes              | shadcn/ui (CLI `shadcn` 4.24)              |                | Los componentes se copian al repo                              |
| Formularios              | react-hook-form 7.92 + Zod 4.6             |                | El mismo esquema Zod valida web, API y herramientas del agente |
| Tablas                   | @tanstack/react-table                      | 9.3.x          |                                                                |
| Gráficas                 | echarts 6.1 + echarts-for-react 3.1        |                | La misma librería en el navegador y en el servidor             |
| SVG a PNG                | @resvg/resvg-js                            | 2.6.x          | Sin Chromium                                                   |
| PDF                      | @react-pdf/renderer                        | 4.9.x          |                                                                |
| Excel                    | exceljs                                    | 4.4.x          |                                                                |
| Base de datos            | PostgreSQL                                 | 18             | 19.0 es muy reciente; esperar                                  |
| ORM                      | Prisma + @prisma/adapter-pg                | **7.10.x**     | No 8.x: aún en versión candidata                               |
| Autenticación            | Better Auth                                | 1.7.x          | Compatible con Next 16 y Prisma 7                              |
| Colas y cron             | pg-boss                                    | 12.x           | Sobre el mismo PostgreSQL                                      |
| IA                       | @anthropic-ai/sdk                          | 1.17.x         | SDK oficial; herramientas con Zod                              |
| Correo                   | nodemailer                                 | 10.x           |                                                                |
| Notificaciones push      | web-push 4.0 + Serwist 9.6 (@serwist/next) |                | PWA del panel                                                  |
| Fechas                   | date-fns 4.4 + @date-fns/tz 1.5            |                | Zona `America/Bogota`                                          |
| Teléfonos                | libphonenumber-js                          | 1.13.x         | Normaliza celulares a formato E.164                            |
| Variables de entorno     | @t3-oss/env-nextjs                         | 0.13.x         | Falla al arrancar si falta una variable                        |
| Logs                     | pino                                       | 10.x           |                                                                |
| Tests unitarios          | Vitest                                     | 5.1.x          |                                                                |
| Tests de punta a punta   | Playwright                                 | 1.65.x         |                                                                |
| Lint                     | ESLint 10 + typescript-eslint 8.74         |                |                                                                |
| Proxy                    | Caddy                                      | 2.11           | _On-demand TLS_ para el dominio de cada barbería               |
| Transcripción (opcional) | whisper.cpp                                | Última estable | Contenedor aparte                                              |
| Monitoreo                | Uptime Kuma                                | 2.x            |                                                                |

Para WhatsApp Cloud API no se usa SDK: son llamadas HTTP a la Graph API con `fetch`, detrás de la interfaz `MessagingProvider`.

### 8.5 Principios

- **Una sola fuente de verdad:** toda la lógica de negocio vive en `packages/core` como funciones puras con tests. `web` y `worker` solo la llaman.
- **Multi-tenant por columna:** todas las tablas de negocio tienen `tenant_id`. El acceso a datos pasa por una capa que exige el tenant. Tests que prueben que una barbería no ve datos de otra.
- **El tenant se resuelve por dominio** en la web, y por el `phone_number_id` de WhatsApp en los webhooks.
- **Integraciones detrás de interfaces** (`MessagingProvider`, `LlmProvider`, `FaceAnalysisProvider`, `PushProvider`, `MailProvider`, `PaymentProvider`) para cambiar de proveedor o simularlas en tests.
- **Idempotencia:** cada mensaje de WhatsApp se procesa una sola vez (clave única por `wa_message_id`), y cada trabajo de pg-boss tiene una clave única por cita y tipo.
- **El webhook responde rápido:** guarda y encola; el trabajo pesado (IA, envíos) lo hace el worker.
- **Agente acotado:** el modelo solo puede actuar con sus herramientas (consultar servicios, abrir el Flow de reserva, ver, mover o cancelar citas, pasar a asesor). Se revisa siempre `stop_reason`, incluido `refusal`, y se registra el consumo de tokens por barbería.
- **Costo medido:** cada mensaje enviado y cada llamada a Claude guarda su costo estimado, para el reporte de consumo del superadmin.

### 8.6 Dónde chatea el asesor

Con la API de WhatsApp los chats no aparecen en el celular, salvo que se use la **coexistencia** de Meta: el mismo número funciona en la app WhatsApp Business del celular de la barbería y en la API a la vez. Opción recomendada: coexistencia, y el asesor responde desde su app de siempre mientras el bot está pausado en ese chat. Plan B: bandeja de chats dentro del panel.

### 8.7 Estructura del repositorio

```
barberia/
├── apps/
│   ├── web/                  # Next.js: sitio público, panel (PWA), API, webhook y endpoint de Flows
│   └── worker/               # Node.js: pg-boss, agente IA, envíos, cron
├── packages/
│   ├── core/                 # reglas de negocio puras: disponibilidad, apartados, recordatorios,
│   │                         # comisiones, fidelización, cumpleaños, ranking, estadísticas
│   ├── db/                   # esquema Prisma, migraciones, cliente con filtro por tenant, seed demo
│   ├── integrations/         # whatsapp, claude, mail, push, whisper, charts (echarts + resvg), pdf, excel
│   ├── jobs/                 # nombres, datos y programación de los trabajos de pg-boss (compartido web/worker)
│   └── config/               # tsconfig, eslint y prettier compartidos
├── infra/
│   ├── docker-compose.yml        # producción: caddy, web, worker, postgres, uptime-kuma, backup, whisper (opcional)
│   ├── docker-compose.dev.yml    # desarrollo: postgres
│   ├── Caddyfile
│   ├── backup/
│   └── whatsapp/templates/       # textos de las plantillas para aprobar en Meta
├── docs/
│   ├── PROYECTO.md
│   └── diagramas/
├── .github/workflows/        # CI: lint, typecheck, test, build de imágenes, despliegue
├── CLAUDE.md
├── turbo.json
└── pnpm-workspace.yaml
```

## 9. Modelo de datos (resumen)

| Tabla                 | Campos clave                                                                                                                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| tenants               | id, nombre, slug, dominio, plan, zona horaria, configuración (JSON), whatsapp_phone_id, google_review_url                                                                                              |
| tenant_features       | tenant_id, feature, activo                                                                                                                                                                             |
| users                 | id, tenant_id, nombre, correo, rol, barber_id opcional                                                                                                                                                 |
| barbers               | id, tenant_id, nombre, foto, comisión %, activo                                                                                                                                                        |
| barber_schedules      | barber_id, día de semana, hora inicio, hora fin                                                                                                                                                        |
| schedule_exceptions   | barber_id, fecha, tipo (libre, horario especial), horas                                                                                                                                                |
| services              | id, tenant_id, nombre, duración, precio, activo                                                                                                                                                        |
| barber_services       | barber_id, service_id, comisión % opcional                                                                                                                                                             |
| customers             | id, tenant_id, nombre, apellido, celular (único por tenant), cumpleaños, correo, cliente_desde, fidelizado, acepta_datos, acepta_marketing, inasistencias                                              |
| appointments          | id, tenant_id, customer_id, barber_id, service_id, inicio, fin, estado, origen, estilo_elegido_id                                                                                                      |
| slot_holds            | barber_id, inicio, fin, vence_en, token                                                                                                                                                                |
| service_closures      | appointment_id, asistió, valor_cobrado, precio_lista, medio_pago, propina, comisión_%, ganancia_barbero, ganancia_barbería, motivo_gratis                                                              |
| reminders             | appointment_id, tipo, programado_para, enviado_en, estado                                                                                                                                              |
| ratings               | appointment_id, barbero, servicio, herramientas, higiene, comentario                                                                                                                                   |
| loyalty_events        | customer_id, tipo (visita, corte gratis ganado, usado, cumpleaños), fecha                                                                                                                              |
| conversations         | tenant_id, celular, estado (bot, asesor), pausado_hasta, último_mensaje_cliente                                                                                                                        |
| messages_log          | conversation_id, dirección, tipo, plantilla, wa_message_id, costo estimado                                                                                                                             |
| style_catalog         | tenant_id, nombre, imagen, formas de rostro, tipos de cabello, incluye barba                                                                                                                           |
| style_analyses        | appointment_id, resultado JSON, opciones, elegido (sin foto)                                                                                                                                           |
| push_subscriptions    | user_id, endpoint, llaves, dispositivo                                                                                                                                                                 |
| usage_costs           | tenant_id, fecha, servicio (whatsapp, claude), categoría, cantidad, costo estimado USD                                                                                                                 |
| report_schedules      | tenant_id, user_id (admin), reporte, frecuencia, canal                                                                                                                                                 |
| daily_stats           | tenant_id, fecha, barber_id, service_id, origen, servicios, inasistencias, clientes nuevos, clientes recurrentes, minutos reservados, minutos disponibles, ingresos, comisiones, calificación promedio |
| subscriptions         | tenant_id, plan, valor mensual, fecha de corte, estado, último pago                                                                                                                                    |
| subscription_payments | subscription_id, fecha, valor, medio, referencia                                                                                                                                                       |
| consents              | customer_id, tipo, aceptado_en, versión de política                                                                                                                                                    |
| audit_log             | tenant_id, user_id, acción, entidad, fecha                                                                                                                                                             |

## 10. Seguridad y datos personales

- Política de tratamiento de datos por barbería, con versión, enlazada en WhatsApp y en la web. Cada aceptación queda en `consents`.
- La foto del rostro no se guarda. Solo el resultado del análisis.
- El cliente puede pedir que se borren sus datos: el admin lo hace desde la ficha y queda en `audit_log`.
- Contraseñas y llaves en variables de entorno, nunca en el repo. Llaves de API de WhatsApp por barbería, cifradas en la base.
- Firma de los webhooks de Meta verificada. Enlaces de reserva firmados y con vencimiento.
- Reportes con dinero solo para el rol admin, también los programados.

## 11. Despliegue en el VPS

- **Servidor:** Hostinger KVM 2 (2 vCPU, 8 GB RAM, 100 GB NVMe), Ubuntu LTS.
- **Contenedores:** caddy, web (Next.js), worker (Node.js + pg-boss), postgres, uptime-kuma, backup y, opcional, whisper.
- **Dominios:** `app.tudominio.com` (panel), `status.tudominio.com` (Uptime Kuma, protegido) y el dominio de cada barbería apuntando al VPS.
- **Memoria estimada:** Next.js ~0,5 GB, worker ~0,3 GB, PostgreSQL ~1 GB, whisper.cpp con modelo pequeño ~0,5 GB. Cabe en los 8 GB con margen.
- **Entornos:** `staging` y `producción` en el mismo VPS al inicio, con bases separadas.
- **Seguridad del servidor:** acceso SSH solo con llave, firewall con solo 80, 443 y SSH, actualizaciones automáticas, Postgres sin puerto público.
- **Capacidad:** estimado para 5 a 15 barberías antes de pasar a un VPS más grande. Medirlo en el piloto.

## 12. Etapas de construcción

Cada etapa termina con algo que se puede probar.

| Etapa                          | Qué se construye                                                                                                                                                                                                                                                         | Listo cuando                                                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| 0. Fundaciones                 | Monorepo con `web`, `worker` y paquetes, Docker de desarrollo, pg-boss funcionando con un trabajo de prueba, esquema Prisma, autenticación con roles, multi-tenant, suscripciones y planes, seed con barbería demo de 5 barberos, CLAUDE.md                              | Se entra al panel con cada rol y una barbería no ve datos de otra (test)                                                            |
| 1. Motor de agenda y web       | Disponibilidad, apartado de hora, sitio público con plantilla por barbería y SEO local (sección 5), reserva web con verificación por código, formulario, agenda principal con filtros, cierre de servicio, horarios y bloqueos                                           | Se reserva desde la web y la cita aparece en la agenda del barbero correcto; tests de disponibilidad en verde                       |
| 2. Despliegue                  | VPS, Caddy, Compose de producción, CI/CD, backups, monitoreo, dominio de la barbería demo                                                                                                                                                                                | La demo está en línea con HTTPS y un push a main la despliega                                                                       |
| 3. WhatsApp                    | App de Meta, número, webhook en Next.js, cola de mensajes en el worker, menú, Flow de reserva con endpoint de datos cifrado, enlace firmado a la web, agente IA con herramientas, asesor con pausa, confirmaciones, recordatorios, aviso al barbero por push, plantillas | Una cita completa se agenda sin salir de WhatsApp y llegan los recordatorios                                                        |
| 4. Postservicio y fidelización | Calificación, enlace de reseña, clientes, cliente desde y marca de fidelizado, importación CSV, corte gratis por visitas, cumpleaños, te extrañamos                                                                                                                      | Un cliente de prueba gana su corte gratis y recibe el mensaje de cumpleaños                                                         |
| 5. Reportes y estadísticas     | Ingresos, comisiones (con las 3 reglas de cortes gratis), producción, clientes, calidad, ranking mensual, tablero de estadísticas con `daily_stats`, exportar PDF y Excel, reportes programados para admins                                                              | Los números cuadran contra un set de datos de prueba calculado a mano y el tablero carga en menos de 2 segundos con un año de datos |
| 6. Premium IA                  | Catálogo de estilos, análisis de rostro y barba, 3 opciones, estilo en la cita, prueba virtual opcional                                                                                                                                                                  | Con 10 selfies de prueba, las recomendaciones son coherentes con el catálogo                                                        |
| 7. Piloto                      | Barbería real, datos reales, revisión diaria de conversaciones 2 semanas                                                                                                                                                                                                 | Indicadores de la sección 1 medidos                                                                                                 |

## 13. Ideas Premium con IA

1. **Asesor de estilo** (sección 4.6), con prueba virtual del corte sobre la foto del cliente.
2. **Ficha de estilo:** el barbero guarda foto del resultado y notas (número de máquina, productos). La próxima vez el cliente pide "lo mismo de la última vez" con un toque.
3. **Reagendamiento predictivo:** el sistema aprende cada cuánto viene cada cliente y le escribe cuando ya le toca, con 3 horas libres de su barbero.
4. **Lista de espera inteligente:** cuando alguien cancela, la hora se ofrece a quienes la querían y la toma el primero que confirme.
5. **Relleno de horas vacías:** detecta huecos del día siguiente y envía una promoción solo a clientes con permiso y cuya frecuencia indica que les toca.
6. **Asistente del dueño por WhatsApp:** resumen diario (citas, ingresos, inasistencias, reseñas) y preguntas libres como "¿cuánto facturó Carlos este mes?", respondidas con los reportes.
7. **Recomendación de productos** después del corte, según el tipo de cabello y barba del análisis. Es el puente a la fase de tienda.

## 14. Decisiones pendientes

- [ ] Nombre del producto.
- [ ] Mascarilla: ¿se agenda sola o como adicional de un corte?
- [ ] Anticipo para reservar: ¿desde el inicio o solo para clientes con inasistencias? Proveedor sugerido: Wompi.
- [ ] Horario del asesor y quién es en la barbería piloto.
- [ ] ¿El número actual de la barbería piloto es WhatsApp Business app? (define si aplica coexistencia).
- [ ] Precio de cada plan y si el cobro de la membresía se automatiza más adelante (por ejemplo con Wompi) o se registra a mano.
- [ ] Proveedor de prueba virtual de cortes (Etapa 6).

## 15. Fuentes

- Coexistencia de WhatsApp Business app y Cloud API: [Hootsuite](https://www.hootsuite.com/whats-new/whatsapp-coexistence-in-business-app-and-cloud-api), [360dialog](https://docs.360dialog.com/docs/hub/embedded-signup/whatsapp-coexistence).
- Política de reseñas de Google contra pedir solo reseñas positivas: [Search Engine Land](https://searchengineland.com/google-review-guidelines-say-discouraging-negative-or-selectively-soliciting-positive-reviews-is-not-allowed-388541).
- Precios y reglas de mensajes de WhatsApp: [Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing). Tarifas de Colombia vigentes desde el 1 de octubre de 2026 según [SleekFlow](https://help.sleekflow.io/es_/whatsapp/pricing); confirmarlas en la tabla de Meta antes de cotizar.
- Precios de Claude: tabla oficial de la API de Anthropic, consultada el 2026-12-05.
- Versiones de librerías: registro de npm y Docker Hub, consultados el 2026-12-05.
