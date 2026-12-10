import { FEATURES } from "@barberia/core";
import { getBookingCatalog, isFeatureEnabledForTenant } from "@barberia/db";
import Image from "next/image";
import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { resolveServableRequestTenant } from "@/lib/tenant";

import ReservaWizard, { type WizardBarber, type WizardService } from "./_components/ReservaWizard";

// La ruta depende del host (resolución de tenant) → render dinámico.
export const dynamic = "force-dynamic";

const WHATSAPP = "573000000000"; // demo; a futuro por tenant

/*
 * Contenido editable del sitio (textos de cara al usuario). Centralizado aquí
 * para re-usar el mismo motor en otro tipo de negocio (p. ej. peluquería
 * femenina): bastaría cambiar estos textos, las imágenes y los tokens de color.
 */
const SERVICE_IMG: Record<string, string> = {
  svc_demo_corte: "/images/servicio-corte.jpg",
  svc_demo_barba: "/images/servicio-barba.jpg",
  svc_demo_corte_barba: "/images/servicio-afeitado.jpg",
  svc_demo_mascarilla: "/images/servicio-facial.jpg",
};
const SERVICE_DESC: Record<string, string> = {
  svc_demo_corte: "tijera y máquina",
  svc_demo_barba: "navaja y perfilado",
  svc_demo_corte_barba: "el ritual completo",
  svc_demo_mascarilla: "limpieza facial",
};
const BARBER_IMG: Record<string, string> = {
  barb_demo_1: "/images/barbero-01.jpg",
  barb_demo_2: "/images/barbero-02.jpg",
  barb_demo_3: "/images/barbero-03.jpg",
  barb_demo_4: "/images/barbero-04.jpg",
};
const BARBER_ROL: Record<string, string> = {
  barb_demo_1: "Fades y diseños",
  barb_demo_2: "Barba y navaja",
  barb_demo_3: "Clásicos",
  barb_demo_4: "Texturizados",
  barb_demo_5: "Turnos variables",
};

const PLACEHOLDER_SERVICE = "/images/servicio-corte.jpg";

function iniciales(nombre: string): string {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

export default async function PublicHome() {
  const tenant = await resolveServableRequestTenant(process.env.DEV_TENANT_SLUG);
  if (!tenant) notFound();
  const catalog = await getBookingCatalog(prisma, tenant.id);
  // La reserva en línea depende del módulo AGENDA (se apaga, p. ej., si la suscripción está
  // suspendida). El sitio informativo se muestra igual; solo cambia la sección de reserva.
  const reservaActiva = await isFeatureEnabledForTenant(prisma, tenant.id, FEATURES.AGENDA);

  const services: WizardService[] = catalog.services.map((s) => ({
    id: s.id,
    nombre: s.nombre,
    duracionMin: s.duracionMin,
    precio: Number.parseInt(s.precio, 10) || 0,
    img: SERVICE_IMG[s.id] ?? PLACEHOLDER_SERVICE,
  }));

  const barbers: WizardBarber[] = catalog.barbers.map((b) => ({
    id: b.id,
    nombre: b.nombre,
    rol: BARBER_ROL[b.id] ?? "Barbero",
    img: BARBER_IMG[b.id] ?? b.foto ?? null,
    mono: iniciales(b.nombre),
    serviceIds: b.serviceIds,
  }));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BarberShop",
    name: "BarberDemo",
    description:
      "Barbería moderna: fades de precisión, barba a navaja y ritual de toalla caliente.",
    address: {
      "@type": "PostalAddress",
      streetAddress: "Cra. 13 #85-32, Chapinero",
      addressCountry: "CO",
    },
    image: "/images/fachada.jpg",
    priceRange: "$$",
    openingHours: "Mo-Sa 09:00-20:00",
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* HÉROE */}
      <header className="hero" id="top">
        <div className="hero-bg desk" />
        <div className="hero-bg mob" />
        <div className="hero-scrim" />
        <div className="hero-inner wrap">
          <div className="rule-top anim-up d1" />
          <h1 className="anim-up d2">
            El oficio
            <br />
            del buen corte
            <span className="thin">Barbería</span>
          </h1>
          <p className="lead anim-up d3">
            Fades de precisión, barba a navaja y ritual de toalla caliente en un espacio de
            concreto, acero y luz baja. Se reserva en un minuto.
          </p>
          <div className="hero-cta anim-up d4">
            <a href="#reserva" className="btn btn-primary">
              Reservar cita
            </a>
            <a href="#servicios" className="btn btn-ghost">
              Ver la carta
            </a>
          </div>
        </div>
      </header>

      {/* TIRA DE ESPECIALIDADES */}
      <div className="strip">
        <ul>
          <li>
            <b>Fade</b> de precisión
          </li>
          <li>
            Barba a <b>navaja</b>
          </li>
          <li>
            Toalla <b>caliente</b>
          </li>
          <li>Diseños y líneas</li>
          <li>Mascarilla facial</li>
        </ul>
      </div>

      <main>
        {/* SERVICIOS */}
        <section className="section" id="servicios">
          <div className="wrap">
            <div className="sec-head reveal">
              <p className="eyebrow">
                <i>01</i> La carta
              </p>
              <h2>Servicios y precios</h2>
              <p className="intro">
                Precios en pesos colombianos. Cada servicio incluye asesoría y terminado.
              </p>
            </div>

            <div className="menu reveal">
              {services.map((s) => (
                <div className="menu-row" key={s.id}>
                  <Image
                    className="thumb"
                    src={s.img}
                    alt={s.nombre}
                    width={84}
                    height={84}
                    sizes="84px"
                  />
                  <div>
                    <h3>{s.nombre}</h3>
                    <div className="dur">
                      {s.duracionMin} minutos{SERVICE_DESC[s.id] ? ` · ${SERVICE_DESC[s.id]}` : ""}
                    </div>
                  </div>
                  <div className="price">
                    <i>$</i>
                    {s.precio.toLocaleString("es-CO")}
                  </div>
                </div>
              ))}
            </div>

            <dl className="ficha reveal">
              <div>
                <dt>Dónde</dt>
                <dd>Chapinero. A dos cuadras de la estación.</dd>
              </div>
              <div>
                <dt>Horario</dt>
                <dd>Lunes a sábado, de 9:00 a.m. a 8:00 p.m.</dd>
              </div>
              <div>
                <dt>Reserva</dt>
                <dd>En línea, sin filas. Confirmación por WhatsApp.</dd>
              </div>
            </dl>
          </div>
        </section>

        {/* BANDA PARALLAX 1 */}
        <section className="band">
          <div className="band-bg" data-parallax>
            <Image src="/images/interior-01.jpg" alt="" fill sizes="100vw" />
          </div>
          <div className="band-scrim" />
          <div className="wrap band-inner">
            <p className="eyebrow">
              <i>—</i> El lugar
            </p>
            <h2>
              Un lugar para volver,
              <br />
              no solo para pasar.
            </h2>
          </div>
        </section>

        {/* EQUIPO */}
        <section className="section" id="equipo">
          <div className="wrap">
            <div className="sec-head reveal">
              <p className="eyebrow">
                <i>02</i> El equipo
              </p>
              <h2>Manos que cortan</h2>
              <p className="intro">
                {barbers.length} barberos, un mismo estándar. Elige con quién te sientas en la
                silla.
              </p>
            </div>
            <div className="team reveal">
              {barbers.map((b) => (
                <div className="barber" key={b.id}>
                  {b.img ? (
                    <Image src={b.img} alt={b.nombre} fill sizes="(max-width: 720px) 50vw, 224px" />
                  ) : (
                    <div className="mono">{b.mono}</div>
                  )}
                  <div className="cap">
                    <span>{b.rol}</span>
                    <b>{b.nombre}</b>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* LOCAL */}
        <section className="section" id="local">
          <div className="wrap">
            <div className="sec-head reveal">
              <p className="eyebrow">
                <i>03</i> El local
              </p>
              <h2>Concreto, acero y calma</h2>
              <p className="intro">
                Un espacio pensado para desconectar mientras te ponen a punto.
              </p>
            </div>
            <div className="exp reveal">
              <figure className="tall">
                <Image
                  src="/images/interior-01.jpg"
                  alt="Interior de la barbería"
                  fill
                  sizes="(max-width: 720px) 50vw, 60vw"
                />
                <figcaption>La sala</figcaption>
              </figure>
              <figure>
                <Image
                  src="/images/servicio-corte.jpg"
                  alt="Corte en proceso"
                  fill
                  sizes="(max-width: 720px) 50vw, 40vw"
                />
                <figcaption>El corte</figcaption>
              </figure>
              <figure>
                <Image
                  src="/images/producto-flatlay.jpg"
                  alt="Productos de barbería"
                  fill
                  sizes="(max-width: 720px) 50vw, 40vw"
                />
                <figcaption>Producto</figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* BANDA PARALLAX 2 */}
        <section className="band">
          <div className="band-bg" data-parallax>
            <Image src="/images/servicio-afeitado.jpg" alt="" fill sizes="100vw" />
          </div>
          <div className="band-scrim" />
          <div className="wrap band-inner">
            <p className="eyebrow">
              <i>—</i> El ritual
            </p>
            <h2>
              Treinta minutos para ti.
              <br />
              El resto del día se nota.
            </h2>
          </div>
        </section>

        {/* RESERVA */}
        <section className="section" id="reserva">
          <div className="wrap">
            <div className="sec-head reveal">
              <p className="eyebrow">
                <i>04</i> Reserva
              </p>
              <h2>Aparta tu cita</h2>
            </div>

            {reservaActiva ? (
              <ReservaWizard
                tenantSlug={tenant.slug}
                zonaHoraria={tenant.zonaHoraria}
                services={services}
                barbers={barbers}
                whatsapp={WHATSAPP}
              />
            ) : (
              <div className="reserva-off reveal">
                <p>
                  La reserva en línea no está disponible por ahora. Escríbenos por WhatsApp y con
                  gusto agendamos tu cita.
                </p>
                <a
                  href={`https://wa.me/${WHATSAPP}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary"
                >
                  Escribir por WhatsApp
                </a>
              </div>
            )}
          </div>
        </section>

        {/* UBICACIÓN */}
        <section className="section" id="ubicacion">
          <div className="wrap">
            <div className="loc reveal">
              <div className="pic" role="img" aria-label="Fachada de BarberDemo de noche" />
              <div className="info">
                <p className="eyebrow">
                  <i>05</i> Ubicación
                </p>
                <h2>Pásate por el local</h2>
                <dl>
                  <dt>Dirección</dt>
                  <dd>
                    Cra. 13 #85-32, Chapinero <span className="muted">(demo)</span>
                  </dd>
                  <dt>Horario</dt>
                  <dd>Lunes a sábado · 9:00 a.m. a 8:00 p.m.</dd>
                  <dt>Domingos</dt>
                  <dd>Cerrado</dd>
                  <dt>WhatsApp</dt>
                  <dd>
                    +57 300 000 0000 <span className="muted">(demo)</span>
                  </dd>
                </dl>
                <div style={{ marginTop: 30 }}>
                  <a href="#reserva" className="btn btn-primary">
                    Reservar cita
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
