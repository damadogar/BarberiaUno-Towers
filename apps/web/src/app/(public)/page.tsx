import { FEATURES } from "@barberia/core";
import { getBookingCatalog, isFeatureEnabledForTenant } from "@barberia/db";
import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { getPublicContext } from "@/lib/public-site";

import ReservaWizard, { type WizardBarber, type WizardService } from "./_components/ReservaWizard";

// La ruta depende del host (resolución de tenant) → render dinámico.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const ctx = await getPublicContext();
  if (!ctx) return { title: "No disponible" };
  const { site } = ctx.config;
  return {
    title: site.seoTitle,
    description: site.seoDescription,
    openGraph: site.ogImageUrl
      ? { title: site.seoTitle, description: site.seoDescription, images: [site.ogImageUrl] }
      : { title: site.seoTitle, description: site.seoDescription },
  };
}

function iniciales(nombre: string): string {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

export default async function PublicHome() {
  const ctx = await getPublicContext();
  if (!ctx) notFound();
  const { tenant, config } = ctx;
  const { site, vertical } = config;

  const catalog = await getBookingCatalog(prisma, tenant.id);
  // La reserva en línea depende del módulo AGENDA (se apaga, p. ej., si la suscripción está
  // suspendida). El sitio informativo se muestra igual; solo cambia la sección de reserva.
  const reservaActiva = await isFeatureEnabledForTenant(prisma, tenant.id, FEATURES.AGENDA);

  const services: WizardService[] = catalog.services.map((s) => ({
    id: s.id,
    nombre: s.nombre,
    duracionMin: s.duracionMin,
    precio: Number.parseInt(s.precio, 10) || 0,
    img: s.imagenUrl,
    descripcion: s.descripcionCorta,
  }));

  const barbers: WizardBarber[] = catalog.barbers.map((b) => ({
    id: b.id,
    nombre: b.nombre,
    rol: b.rolPublico ?? "Profesional",
    img: b.foto,
    mono: iniciales(b.nombre),
    serviceIds: b.serviceIds,
  }));

  const gallery = site.galleryImages;
  const band1 = gallery[0] ?? site.heroImageDesktop;
  const band2 = gallery[1] ?? gallery[0] ?? site.heroImageDesktop;
  const whatsapp = site.phoneE164;
  const brandName = site.brandName;
  const [heroLine1, ...heroRest] = site.heroTitle.split("\n");

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": vertical === "peluqueria" ? "HairSalon" : "BarberShop",
    name: brandName,
    description: site.seoDescription,
    ...(site.addressLine
      ? {
          address: {
            "@type": "PostalAddress",
            streetAddress: site.addressLine,
            addressCountry: "CO",
          },
        }
      : {}),
    ...(site.ogImageUrl ? { image: site.ogImageUrl } : {}),
    priceRange: "$$",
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
            {heroLine1}
            {heroRest.map((line, i) => (
              <span key={i}>
                <br />
                {line}
              </span>
            ))}
            <span className="thin">{site.tagline}</span>
          </h1>
          <p className="lead anim-up d3">{site.heroSubtitle}</p>
          <div className="hero-cta anim-up d4">
            <a href="#reserva" className="btn btn-primary">
              {site.ctaLabel}
            </a>
            <a href="#servicios" className="btn btn-ghost">
              Ver la carta
            </a>
          </div>
        </div>
      </header>

      {/* TIRA DE ESPECIALIDADES (desde el catálogo real) */}
      {services.length > 0 && (
        <div className="strip">
          <ul>
            {services.slice(0, 6).map((s) => (
              <li key={s.id}>{s.nombre}</li>
            ))}
          </ul>
        </div>
      )}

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
                  {s.img ? (
                    <Image
                      className="thumb"
                      src={s.img}
                      alt={s.nombre}
                      width={84}
                      height={84}
                      sizes="84px"
                    />
                  ) : (
                    <div className="thumb thumb-none" aria-hidden />
                  )}
                  <div>
                    <h3>{s.nombre}</h3>
                    <div className="dur">
                      {s.duracionMin} minutos{s.descripcion ? ` · ${s.descripcion}` : ""}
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
              {site.addressLine && (
                <div>
                  <dt>Dónde</dt>
                  <dd>{site.addressLine}</dd>
                </div>
              )}
              <div>
                <dt>Horario</dt>
                <dd>{site.hoursText}</dd>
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
          {band1 && (
            <div className="band-bg" data-parallax>
              <Image src={band1} alt="" fill sizes="100vw" />
            </div>
          )}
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
              <h2>Manos que cuidan</h2>
              <p className="intro">
                {barbers.length} profesionales, un mismo estándar. Elige con quién te sientas en la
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

        {/* LOCAL (solo si hay imágenes de galería) */}
        {gallery.length > 0 && (
          <section className="section" id="local">
            <div className="wrap">
              <div className="sec-head reveal">
                <p className="eyebrow">
                  <i>03</i> El local
                </p>
                <h2>{site.aboutText}</h2>
              </div>
              <div className="exp reveal">
                {gallery.slice(0, 3).map((src, i) => (
                  <figure className={i === 0 ? "tall" : undefined} key={src}>
                    <Image
                      src={src}
                      alt=""
                      fill
                      sizes="(max-width: 720px) 50vw, 40vw"
                    />
                    <figcaption>{["La sala", "El detalle", "Producto"][i]}</figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* BANDA PARALLAX 2 */}
        <section className="band">
          {band2 && (
            <div className="band-bg" data-parallax>
              <Image src={band2} alt="" fill sizes="100vw" />
            </div>
          )}
          <div className="band-scrim" />
          <div className="wrap band-inner">
            <p className="eyebrow">
              <i>—</i> El ritual
            </p>
            <h2>
              Un rato para ti.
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
                whatsapp={whatsapp}
              />
            ) : (
              <div className="reserva-off reveal">
                <p>
                  La reserva en línea no está disponible por ahora.
                  {whatsapp ? " Escríbenos por WhatsApp y con gusto agendamos tu cita." : ""}
                </p>
                {whatsapp && (
                  <a
                    href={`https://wa.me/${whatsapp}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary"
                  >
                    Escribir por WhatsApp
                  </a>
                )}
              </div>
            )}
          </div>
        </section>

        {/* UBICACIÓN */}
        <section className="section" id="ubicacion">
          <div className="wrap">
            <div className="loc reveal">
              <div className="pic" role="img" aria-label={`Fachada de ${brandName}`} />
              <div className="info">
                <p className="eyebrow">
                  <i>05</i> Ubicación
                </p>
                <h2>Pásate por el local</h2>
                <dl>
                  {site.addressLine && (
                    <>
                      <dt>Dirección</dt>
                      <dd>{site.addressLine}</dd>
                    </>
                  )}
                  <dt>Horario</dt>
                  <dd>{site.hoursText}</dd>
                  <dt>Domingos</dt>
                  <dd>{site.sundayText}</dd>
                  {whatsapp && (
                    <>
                      <dt>WhatsApp</dt>
                      <dd>+{whatsapp}</dd>
                    </>
                  )}
                </dl>
                <div style={{ marginTop: 30 }}>
                  <a href="#reserva" className="btn btn-primary">
                    {site.ctaLabel}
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
