import path from "node:path";
import { fileURLToPath } from "node:url";

import { catalogDefaults, publicConfigDefaults } from "@barberia/core";
import dotenv from "dotenv";

import { createPrismaClient, Prisma } from "../src/index";

// El seed de Prisma 7 corre como un comando aparte: carga el .env de la raíz nosotros mismos.
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../.env"), quiet: true });

/**
 * Seed de la barbería de demostración (E0.7). Idempotente: usa IDs estables con upsert, así que
 * puede correrse muchas veces sin duplicar. Siembra SOLO datos de dominio; los usuarios de login
 * (admin y por rol) se crean con Better Auth en E0.8, para evitar el ciclo de dependencias
 * db -> auth -> db. Usa el cliente base (dueño): es una tarea de plataforma.
 */
const prisma = createPrismaClient();

const TENANT_ID = "tenant_demo";
const H_INICIO = 9 * 60; // 09:00 en minutos desde medianoche (hora local de la barbería)
const H_FIN = 19 * 60; // 19:00

type ServicioSeed = {
  id: string;
  nombre: string;
  duracionMin: number;
  precio: string;
  descripcionCorta: string;
  imagenUrl: string;
};
const SERVICIOS: ServicioSeed[] = [
  { id: "svc_demo_corte", nombre: "Corte", duracionMin: 30, precio: "25000", descripcionCorta: "tijera y máquina", imagenUrl: "/images/servicio-corte.jpg" },
  { id: "svc_demo_barba", nombre: "Barba", duracionMin: 20, precio: "18000", descripcionCorta: "navaja y perfilado", imagenUrl: "/images/servicio-barba.jpg" },
  { id: "svc_demo_corte_barba", nombre: "Corte + Barba", duracionMin: 45, precio: "38000", descripcionCorta: "el ritual completo", imagenUrl: "/images/servicio-afeitado.jpg" },
  { id: "svc_demo_mascarilla", nombre: "Mascarilla", duracionMin: 15, precio: "15000", descripcionCorta: "limpieza facial", imagenUrl: "/images/servicio-facial.jpg" },
];

type BarberoSeed = {
  id: string;
  nombre: string;
  comisionPct: string;
  turnosVariables: boolean;
  rolPublico: string;
  foto: string | null;
};
const BARBEROS: BarberoSeed[] = [
  { id: "barb_demo_1", nombre: "Carlos Mena", comisionPct: "50", turnosVariables: false, rolPublico: "Fades y diseños", foto: "/images/barbero-01.jpg" },
  { id: "barb_demo_2", nombre: "Julián Rivas", comisionPct: "50", turnosVariables: false, rolPublico: "Barba y navaja", foto: "/images/barbero-02.jpg" },
  { id: "barb_demo_3", nombre: "Andrés Soto", comisionPct: "45", turnosVariables: false, rolPublico: "Clásicos", foto: "/images/barbero-03.jpg" },
  { id: "barb_demo_4", nombre: "Miguel Daza", comisionPct: "45", turnosVariables: false, rolPublico: "Texturizados", foto: "/images/barbero-04.jpg" },
  { id: "barb_demo_5", nombre: "Diego Luna", comisionPct: "55", turnosVariables: true, rolPublico: "Turnos variables", foto: null },
];

// Marca y contenido público de la demo (white-label, MT-2): parte de los defaults del vertical
// "barbería" y sobrescribe con el contenido real de la demo, para que el sitio público (MT-3) lo
// lea desde datos y no desde código.
const DEMO_BASE = publicConfigDefaults("barberia", "BarberDemo");
const DEMO_CONFIG = {
  vertical: "barberia",
  branding: DEMO_BASE.branding,
  site: {
    ...DEMO_BASE.site,
    heroSubtitle:
      "Fades de precisión, barba a navaja y ritual de toalla caliente en un espacio de concreto, acero y luz baja. Se reserva en un minuto.",
    aboutText: "Concreto, acero y calma. Un espacio pensado para desconectar mientras te ponen a punto.",
    addressLine: "Cra. 13 #85-32, Chapinero",
    phoneE164: "573000000000",
    heroImageDesktop: "/images/hero-16x9.jpg",
    heroImageMobile: "/images/hero-9x16.jpg",
    ogImageUrl: "/images/fachada.jpg",
    galleryImages: [
      "/images/interior-01.jpg",
      "/images/servicio-corte.jpg",
      "/images/producto-flatlay.jpg",
    ],
  },
};

// Peluquería de ejemplo (otro vertical): misma plataforma, marca/colores/catálogo propios del vertical
// "peluquería". Demuestra que adaptar a un cliente femenino es solo datos. Sin imágenes propias aún
// (el sitio público degrada con los colores de marca); el catálogo sale de los presets del core.
const PELU_BASE = publicConfigDefaults("peluqueria", "Salón Demo");
const PELU_CONFIG = {
  vertical: "peluqueria",
  branding: PELU_BASE.branding,
  site: {
    ...PELU_BASE.site,
    addressLine: "Calle 70 #10-20, Chapinero",
    phoneE164: "573000000001",
  },
};

const NOMBRES = [
  "Juan",
  "Pedro",
  "Luis",
  "Mateo",
  "Santiago",
  "Felipe",
  "David",
  "Andrés",
  "Camilo",
  "Esteban",
  "Nicolás",
  "Sebastián",
  "Tomás",
  "Daniel",
  "Samuel",
  "Alejandro",
  "Gabriel",
  "Martín",
  "Óscar",
  "Iván",
];
const APELLIDOS = [
  "Gómez",
  "Rodríguez",
  "Martínez",
  "López",
  "García",
  "Pérez",
  "Sánchez",
  "Ramírez",
  "Torres",
  "Flores",
  "Vargas",
  "Castro",
  "Rojas",
  "Moreno",
  "Jiménez",
  "Ortiz",
  "Ruiz",
  "Álvarez",
  "Romero",
  "Suárez",
];

async function main(): Promise<void> {
  // 1) Tenant demo (plan Premium) + suscripción activa.
  const tenant = await prisma.tenant.upsert({
    where: { id: TENANT_ID },
    // Re-seed deja la demo servible (restablece el corte duro si se apagó al probar) y refresca marca.
    update: {
      nombre: "BarberDemo",
      activo: true,
      configuracion: DEMO_CONFIG as unknown as Prisma.InputJsonValue,
    },
    create: {
      id: TENANT_ID,
      nombre: "BarberDemo",
      slug: "barberia-demo",
      dominio: "demo.localhost",
      plan: "PREMIUM",
      activo: true,
      configuracion: DEMO_CONFIG as unknown as Prisma.InputJsonValue,
      googleReviewUrl: "https://g.page/r/demo/review",
    },
  });

  await prisma.subscription.upsert({
    where: { tenantId: tenant.id },
    update: {},
    create: {
      id: "sub_demo",
      tenantId: tenant.id,
      plan: "PREMIUM",
      valorMensual: "120000",
      diaCorte: 1,
      estado: "ACTIVA",
    },
  });

  // 2) Servicios.
  for (const s of SERVICIOS) {
    await prisma.service.upsert({
      where: { id: s.id },
      update: {
        nombre: s.nombre,
        duracionMin: s.duracionMin,
        precio: s.precio,
        descripcionCorta: s.descripcionCorta,
        imagenUrl: s.imagenUrl,
      },
      create: {
        id: s.id,
        tenantId: tenant.id,
        nombre: s.nombre,
        duracionMin: s.duracionMin,
        precio: s.precio,
        descripcionCorta: s.descripcionCorta,
        imagenUrl: s.imagenUrl,
      },
    });
  }

  // 3) Barberos (4 de turno fijo + 1 de turnos variables).
  for (const b of BARBEROS) {
    await prisma.barber.upsert({
      where: { id: b.id },
      update: {
        nombre: b.nombre,
        comisionPct: b.comisionPct,
        turnosVariables: b.turnosVariables,
        rolPublico: b.rolPublico,
        foto: b.foto,
      },
      create: {
        id: b.id,
        tenantId: tenant.id,
        nombre: b.nombre,
        comisionPct: b.comisionPct,
        turnosVariables: b.turnosVariables,
        rolPublico: b.rolPublico,
        foto: b.foto,
      },
    });

    // 3a) Cada barbero ofrece todos los servicios.
    for (const s of SERVICIOS) {
      await prisma.barberService.upsert({
        where: { barberId_serviceId: { barberId: b.id, serviceId: s.id } },
        update: {},
        create: { id: `bs_${b.id}_${s.id}`, tenantId: tenant.id, barberId: b.id, serviceId: s.id },
      });
    }

    // 3b) Horario L–S (lunes=1 .. sábado=6) solo para los de turno fijo.
    if (!b.turnosVariables) {
      for (let dia = 1; dia <= 6; dia++) {
        const id = `sch_${b.id}_${dia}`;
        await prisma.barberSchedule.upsert({
          where: { id },
          update: { horaInicio: H_INICIO, horaFin: H_FIN },
          create: {
            id,
            tenantId: tenant.id,
            barberId: b.id,
            diaSemana: dia,
            horaInicio: H_INICIO,
            horaFin: H_FIN,
          },
        });
      }
    }
  }

  // 4) 20 clientes con celular E.164 único por tenant y cumpleaños variados.
  for (let i = 0; i < 20; i++) {
    const id = `cust_demo_${i + 1}`;
    const celular = `+5730000${String(1000 + i).padStart(5, "0")}`;
    await prisma.customer.upsert({
      where: { id },
      update: {},
      create: {
        id,
        tenantId: tenant.id,
        nombre: NOMBRES[i] ?? `Cliente${i + 1}`,
        apellido: APELLIDOS[i] ?? "Demo",
        celular,
        cumpleanosDia: ((i * 3) % 28) + 1,
        cumpleanosMes: (i % 12) + 1,
        aceptaDatos: true,
        aceptaMarketing: i % 2 === 0,
      },
    });
  }

  // 5) Catálogo de estilos del asesor (Premium, §4.6), etiquetado por rostro y cabello.
  const ESTILOS = [
    { nombre: "Fade medio con barba", formasRostro: ["ovalado", "cuadrado"], tiposCabello: ["liso", "ondulado"], incluyeBarba: true },
    { nombre: "Pompadour clásico", formasRostro: ["ovalado", "alargado"], tiposCabello: ["ondulado"], incluyeBarba: false },
    { nombre: "Crew cut", formasRostro: ["cuadrado", "redondo"], tiposCabello: ["liso", "rizado"], incluyeBarba: false },
    { nombre: "Texturizado desordenado", formasRostro: ["corazon", "diamante"], tiposCabello: ["ondulado", "rizado"], incluyeBarba: false },
    { nombre: "Afro definido", formasRostro: ["redondo", "ovalado"], tiposCabello: ["crespo"], incluyeBarba: false },
    { nombre: "Barba completa esculpida", formasRostro: ["alargado", "triangular"], tiposCabello: ["liso", "ondulado"], incluyeBarba: true },
  ];
  for (let i = 0; i < ESTILOS.length; i++) {
    const e = ESTILOS[i]!;
    await prisma.styleCatalog.upsert({
      where: { id: `style_demo_${i + 1}` },
      update: {},
      create: { id: `style_demo_${i + 1}`, tenantId: tenant.id, ...e },
    });
  }

  const [barberos, servicios, clientes, horarios] = await Promise.all([
    prisma.barber.count({ where: { tenantId: tenant.id } }),
    prisma.service.count({ where: { tenantId: tenant.id } }),
    prisma.customer.count({ where: { tenantId: tenant.id } }),
    prisma.barberSchedule.count({ where: { tenantId: tenant.id } }),
  ]);
  console.log(
    `✔ Seed demo "${tenant.nombre}" (${tenant.slug}): ${barberos} barberos, ${servicios} servicios, ${horarios} horarios, ${clientes} clientes.`,
  );

  await seedPeluqueriaDemo();
}

/** Peluquería de ejemplo (segundo vertical), idempotente con IDs estables. Catálogo desde los presets. */
async function seedPeluqueriaDemo(): Promise<void> {
  const PELU_ID = "tenant_pelu_demo";
  const catalogo = catalogDefaults("peluqueria");

  const tenant = await prisma.tenant.upsert({
    where: { id: PELU_ID },
    update: {
      nombre: "Salón Demo",
      activo: true,
      configuracion: PELU_CONFIG as unknown as Prisma.InputJsonValue,
    },
    create: {
      id: PELU_ID,
      nombre: "Salón Demo",
      slug: "peluqueria-demo",
      dominio: "pelu.localhost",
      plan: "PRO",
      activo: true,
      configuracion: PELU_CONFIG as unknown as Prisma.InputJsonValue,
    },
    select: { id: true },
  });

  await prisma.subscription.upsert({
    where: { tenantId: tenant.id },
    update: {},
    create: {
      id: "sub_pelu_demo",
      tenantId: tenant.id,
      plan: "PRO",
      valorMensual: "80000",
      diaCorte: 1,
      estado: "ACTIVA",
    },
  });

  const serviceIds: string[] = [];
  for (const [i, s] of catalogo.services.entries()) {
    const id = `svc_pelu_${i}`;
    await prisma.service.upsert({
      where: { id },
      update: {
        nombre: s.nombre,
        duracionMin: s.duracionMin,
        precio: s.precio,
        descripcionCorta: s.descripcionCorta,
      },
      create: {
        id,
        tenantId: tenant.id,
        nombre: s.nombre,
        duracionMin: s.duracionMin,
        precio: s.precio,
        descripcionCorta: s.descripcionCorta,
      },
    });
    serviceIds.push(id);
  }

  for (const [j, st] of catalogo.staff.entries()) {
    const bid = `barb_pelu_${j}`;
    await prisma.barber.upsert({
      where: { id: bid },
      update: { nombre: st.nombre, comisionPct: st.comisionPct, rolPublico: st.rolPublico },
      create: {
        id: bid,
        tenantId: tenant.id,
        nombre: st.nombre,
        comisionPct: st.comisionPct,
        rolPublico: st.rolPublico,
      },
    });
    for (const serviceId of serviceIds) {
      await prisma.barberService.upsert({
        where: { barberId_serviceId: { barberId: bid, serviceId } },
        update: {},
        create: { id: `bs_${bid}_${serviceId}`, tenantId: tenant.id, barberId: bid, serviceId },
      });
    }
    for (const dia of catalogo.horario.dias) {
      const id = `sch_${bid}_${dia}`;
      await prisma.barberSchedule.upsert({
        where: { id },
        update: { horaInicio: catalogo.horario.horaInicioMin, horaFin: catalogo.horario.horaFinMin },
        create: {
          id,
          tenantId: tenant.id,
          barberId: bid,
          diaSemana: dia,
          horaInicio: catalogo.horario.horaInicioMin,
          horaFin: catalogo.horario.horaFinMin,
        },
      });
    }
  }

  const [barberos, servicios] = await Promise.all([
    prisma.barber.count({ where: { tenantId: tenant.id } }),
    prisma.service.count({ where: { tenantId: tenant.id } }),
  ]);
  console.log(
    `✔ Seed peluquería "Salón Demo" (peluqueria-demo): ${barberos} profesionales, ${servicios} servicios.`,
  );
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });
