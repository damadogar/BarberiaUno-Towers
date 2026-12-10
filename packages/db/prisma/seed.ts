import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";

import { createPrismaClient } from "../src/index";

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

type ServicioSeed = { id: string; nombre: string; duracionMin: number; precio: string };
const SERVICIOS: ServicioSeed[] = [
  { id: "svc_demo_corte", nombre: "Corte", duracionMin: 30, precio: "25000" },
  { id: "svc_demo_barba", nombre: "Barba", duracionMin: 20, precio: "18000" },
  { id: "svc_demo_corte_barba", nombre: "Corte + Barba", duracionMin: 45, precio: "38000" },
  { id: "svc_demo_mascarilla", nombre: "Mascarilla", duracionMin: 15, precio: "15000" },
];

type BarberoSeed = { id: string; nombre: string; comisionPct: string; turnosVariables: boolean };
const BARBEROS: BarberoSeed[] = [
  { id: "barb_demo_1", nombre: "Carlos Mena", comisionPct: "50", turnosVariables: false },
  { id: "barb_demo_2", nombre: "Julián Rivas", comisionPct: "50", turnosVariables: false },
  { id: "barb_demo_3", nombre: "Andrés Soto", comisionPct: "45", turnosVariables: false },
  { id: "barb_demo_4", nombre: "Miguel Daza", comisionPct: "45", turnosVariables: false },
  { id: "barb_demo_5", nombre: "Diego Luna", comisionPct: "55", turnosVariables: true },
];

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
    // Re-seed deja la demo servible (restablece el corte duro si se apagó al probar).
    update: { activo: true },
    create: {
      id: TENANT_ID,
      nombre: "Barbería Demo Towers",
      slug: "barberia-demo",
      dominio: "demo.localhost",
      plan: "PREMIUM",
      activo: true,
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
      update: { nombre: s.nombre, duracionMin: s.duracionMin, precio: s.precio },
      create: {
        id: s.id,
        tenantId: tenant.id,
        nombre: s.nombre,
        duracionMin: s.duracionMin,
        precio: s.precio,
      },
    });
  }

  // 3) Barberos (4 de turno fijo + 1 de turnos variables).
  for (const b of BARBEROS) {
    await prisma.barber.upsert({
      where: { id: b.id },
      update: { nombre: b.nombre, comisionPct: b.comisionPct, turnosVariables: b.turnosVariables },
      create: {
        id: b.id,
        tenantId: tenant.id,
        nombre: b.nombre,
        comisionPct: b.comisionPct,
        turnosVariables: b.turnosVariables,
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

  const [barberos, servicios, clientes, horarios] = await Promise.all([
    prisma.barber.count({ where: { tenantId: tenant.id } }),
    prisma.service.count({ where: { tenantId: tenant.id } }),
    prisma.customer.count({ where: { tenantId: tenant.id } }),
    prisma.barberSchedule.count({ where: { tenantId: tenant.id } }),
  ]);
  console.log(
    `✔ Seed demo "${tenant.nombre}" (${tenant.slug}): ${barberos} barberos, ${servicios} servicios, ${horarios} horarios, ${clientes} clientes.`,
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
