// Asesor de estilo por chat (E6.4). Flujo conversacional que arranca tras confirmar una reserva:
//   OFRECIDO → CONSENTIMIENTO (foto = dato sensible, Ley 1581) → ESPERANDO_FOTO → ELIGIENDO.
// La selfie llega como imagen; se procesa para la clasificación y NO se persiste (solo el JSON del
// análisis, en `analyzeAppointmentStyle`). La llamada al modelo de visión la inyecta la app
// (`runVision`), para no acoplar esta capa al proveedor ni a la clave por tenant.
import { isAffirmative, isCancel, parseChoice } from "@barberia/core";

import { analyzeAppointmentStyle, chooseStyle, StyleError } from "./style";
import type { PrismaClient } from "../generated/client/index.js";

export type StylePaso = "OFRECIDO" | "CONSENTIMIENTO" | "ESPERANDO_FOTO" | "ELIGIENDO";

export interface ChatStyleState {
  paso: StylePaso;
  appointmentId: string;
  analysisId?: string;
  /** Opciones ofrecidas (mínimo para resolver la elección por número). */
  opciones?: { id: string; nombre: string }[];
}

/** Imagen entrante (selfie). No se persiste en ninguna parte. */
export interface StyleImage {
  base64: string;
  mediaType: string;
}

export interface StyleStepResult {
  replies: string[];
  /** null = el flujo terminó (completado o cancelado). */
  nextState: ChatStyleState | null;
}

export interface StyleDeps {
  base: PrismaClient;
  tenantId: string;
  /** Versión de la política de datos vigente, para el consentimiento de uso de foto. */
  versionPolitica: string;
  /** Llama al modelo de visión con las imágenes y devuelve el texto crudo. La app la inyecta. */
  runVision?: (images: StyleImage[]) => Promise<string>;
}

const SALIDA =
  "Sin problema. Cuando quieras una recomendación de corte, escríbenos. ¡Te esperamos! 💈";

/** Mensaje que ofrece el asesor de estilo, para enviar justo después de confirmar la reserva. */
export function styleOffer(appointmentId: string): StyleStepResult {
  return {
    replies: [
      "✨ ¿Quieres que te recomendemos un corte y una barba según tu rostro? Responde *sí* o *no*.",
    ],
    nextState: { paso: "OFRECIDO", appointmentId },
  };
}

/** Avanza el flujo del asesor según el paso actual. `image` llega solo si el mensaje trae una foto. */
export async function advanceStyle(
  deps: StyleDeps,
  state: ChatStyleState,
  text: string,
  image?: StyleImage | null,
): Promise<StyleStepResult> {
  switch (state.paso) {
    case "OFRECIDO":
      if (isAffirmative(text)) {
        return {
          replies: [
            "Tu foto es un *dato sensible*: la usaríamos solo para esta recomendación y no la " +
              "guardamos. ¿Autorizas su uso? Responde *sí* para continuar o *no* para omitir.",
          ],
          nextState: { ...state, paso: "CONSENTIMIENTO" },
        };
      }
      return { replies: [SALIDA], nextState: null };

    case "CONSENTIMIENTO":
      if (isAffirmative(text)) {
        return {
          replies: ["📸 Envíame una *selfie de frente*, con buena luz. Si quieres, agrega una de perfil."],
          nextState: { ...state, paso: "ESPERANDO_FOTO" },
        };
      }
      return {
        replies: ["Entendido, no usaremos tu foto. Igual te esperamos para tu cita. 💈"],
        nextState: null,
      };

    case "ESPERANDO_FOTO":
      return advanceFoto(deps, state, text, image);

    case "ELIGIENDO":
      return advanceEleccion(deps, state, text);
  }
}

async function advanceFoto(
  deps: StyleDeps,
  state: ChatStyleState,
  text: string,
  image?: StyleImage | null,
): Promise<StyleStepResult> {
  if (!image) {
    if (isCancel(text)) return { replies: [SALIDA], nextState: null };
    return {
      replies: ["Envíame una *foto* de frente para analizar tu rostro, o escribe *cancelar*."],
      nextState: state,
    };
  }
  if (!deps.runVision) {
    return {
      replies: ["El asesor de estilo no está disponible en este momento. Lo retomamos luego. 💈"],
      nextState: null,
    };
  }

  let result;
  try {
    result = await analyzeAppointmentStyle(
      deps.base,
      deps.tenantId,
      { appointmentId: state.appointmentId, versionPolitica: deps.versionPolitica },
      () => deps.runVision!([image]),
    );
  } catch (e) {
    if (e instanceof StyleError) {
      return {
        replies: [`${e.message}`],
        nextState: state, // sigue esperando una foto mejor
      };
    }
    throw e;
  }

  if (result.opciones.length === 0) {
    return {
      replies: [
        "Analicé tu rostro, pero por ahora no tengo estilos para recomendarte. El equipo te asesora en tu cita. 💈",
      ],
      nextState: null,
    };
  }

  const lista = result.opciones
    .map((o, i) => `${i + 1}. *${o.nombre}* — ${o.razon}.`)
    .join("\n");
  return {
    replies: [`Según tu rostro, te irían muy bien:\n${lista}\n\nResponde con el *número* que más te guste.`],
    nextState: {
      paso: "ELIGIENDO",
      appointmentId: state.appointmentId,
      analysisId: result.analysisId,
      opciones: result.opciones.map((o) => ({ id: o.id, nombre: o.nombre })),
    },
  };
}

async function advanceEleccion(
  deps: StyleDeps,
  state: ChatStyleState,
  text: string,
): Promise<StyleStepResult> {
  if (isCancel(text)) {
    return { replies: ["Listo, no elegimos ninguno. Lo vemos en tu cita. 💈"], nextState: null };
  }
  const opciones = state.opciones ?? [];
  const idx = parseChoice(text, opciones.length);
  if (idx === null || !state.analysisId) {
    return {
      replies: [`Responde con el número de la opción (1 a ${opciones.length}).`],
      nextState: state,
    };
  }
  const elegido = opciones[idx]!;
  await chooseStyle(deps.base, deps.tenantId, { analysisId: state.analysisId, styleId: elegido.id });
  return {
    replies: [`¡Buena elección! Anotamos *${elegido.nombre}* para tu cita. Tu barbero ya lo verá. 💈`],
    nextState: null,
  };
}
