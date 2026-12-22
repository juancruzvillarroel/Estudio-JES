import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { ApiError, GoogleGenAI } from "@google/genai";
import { z } from "zod";

/**
 * Lo que hace la IA con el audio de la burbuja del micrófono: escucharlo,
 * reconocer de qué obra se habla y armar el punteo. Va del lado del servidor
 * porque usa claves secretas que no pueden llegar al navegador.
 *
 * Usa el primer proveedor que tenga clave cargada:
 *
 *   1. Gemini (GEMINI_API_KEY). Es el que usa el estudio: tiene plan gratuito
 *      y escucha el audio directamente, así que hace todo en una llamada.
 *   2. Claude (ANTHROPIC_API_KEY) + OpenAI (OPENAI_API_KEY) para pasar el
 *      audio a texto, porque Claude no recibe audio. Queda por si algún día se
 *      prefiere pagar: alcanza con cargar las claves, sin tocar código.
 *
 * Sin ninguna, o si la IA falla, se tira `ErrorAsistente`: quien llama guarda
 * el audio igual, sin procesar, para no perder lo que se dictó.
 */

/** Error con un mensaje ya listo para mostrarle al usuario. */
export class ErrorAsistente extends Error {}

export type ObraParaIA = { id: string; nombre: string; barrio: string | null; direccion: string | null };

export type AudioProcesado = {
  /** Null si en el audio no se reconoce ninguna de las obras. */
  proyectoId: string | null;
  transcripcion: string;
  puntos: string[];
};

export async function procesarAudio({
  audio,
  obras,
}: {
  audio: File;
  obras: ObraParaIA[];
}): Promise<AudioProcesado> {
  let resultado: Omit<AudioProcesado, "proyectoId"> & { obra: string };
  if (process.env.GEMINI_API_KEY) {
    resultado = await conGemini(audio, obras);
  } else if (process.env.ANTHROPIC_API_KEY) {
    const transcripcion = await transcribirConOpenAI(audio);
    resultado = { transcripcion, ...(await ordenarConClaude(transcripcion, obras)) };
  } else {
    throw new ErrorAsistente("No hay ninguna IA configurada para escuchar el audio.");
  }

  const proyectoId = elegirObra(obras, resultado.transcripcion, resultado.obra);
  const puntos = resultado.puntos.map((p) => p.trim().replace(/^[-•*]\s*/, "")).filter(Boolean);
  if (!resultado.transcripcion.trim() && puntos.length === 0) {
    throw new ErrorAsistente("No se escuchó nada en el audio.");
  }
  return { proyectoId, transcripcion: resultado.transcripcion.trim(), puntos };
}

/** Minúsculas y sin tildes, para comparar nombres de obras con lo dictado. */
function normalizar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/**
 * Decide la obra de la minuta. Primero mira el texto: si en lo dictado aparece
 * el nombre de una sola obra ("salgo de Argerich"), es esa, sin depender de la
 * IA. Solo si no aparece ninguna, o aparecen varias, se usa lo que respondió
 * la IA, que puede reconocer la obra por la calle u otra referencia.
 *
 * Es así porque pasó: con un audio largo la IA asignó Bolivia a una minuta que
 * empezaba "Estoy saliendo de Argerich". El texto transcripto, en cambio, era
 * correcto.
 */
function elegirObra(obras: ObraParaIA[], transcripcion: string, respuestaIA: string): string | null {
  const texto = ` ${normalizar(transcripcion).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const nombradas = obras.filter((o) => {
    const nombre = normalizar(o.nombre).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    return nombre.length >= 3 && texto.includes(` ${nombre} `);
  });
  if (nombradas.length === 1) return nombradas[0].id;

  // La IA devuelve el nombre de la obra tal cual figura en la lista (antes
  // devolvía el id interno, y un id largo es fácil de copiar mal).
  const segunIA = normalizar(respuestaIA).trim();
  if (!segunIA) return null;
  const candidatas = nombradas.length > 1 ? nombradas : obras;
  return candidatas.find((o) => normalizar(o.nombre).trim() === segunIA)?.id ?? null;
}

// ---------------------------------------------------------------------------
// Instrucciones (las mismas para cualquier proveedor)
// ---------------------------------------------------------------------------

function instrucciones(obras: ObraParaIA[]) {
  const lista = obras
    .map((o) => `- ${o.nombre}${o.direccion ? ` (${o.direccion}${o.barrio ? `, ${o.barrio}` : ""})` : ""}`)
    .join("\n");
  return `Sos el asistente de minutas de obra de un estudio de arquitectura de Buenos Aires.
Te llega lo que un integrante del equipo dictó, normalmente al salir de una visita de obra. Tu trabajo:

1. Reconocer de qué obra habla. Las obras del estudio son estas (se las suele nombrar por el nombre o por la calle):
${lista}
Devolvé en "obra" el nombre de la obra exactamente como figura al principio del renglón (por ejemplo "${obras[0]?.nombre ?? "ARGERICH"}"). Si no nombra ninguna de la lista o no está claro, devolvé "".

2. Armar un punteo de lo que contó: una lista simple de renglones cortos, sin títulos ni categorías.
- Un tema por renglón, en una oración clara en español rioplatense.
- No agregues nada que no se haya dicho. Si algo es ambiguo, dejalo como lo dijo.
- Sacá muletillas, repeticiones y correcciones del dictado ("eh", "o sea", "no, perdón").
- No repitas el nombre de la obra en cada renglón.
- Mantené medidas, cantidades, nombres de gremios y de personas tal como se dijeron.`;
}

// ---------------------------------------------------------------------------
// Gemini
// ---------------------------------------------------------------------------

const RespuestaGeminiSchema = z.object({
  obra: z.string(),
  transcripcion: z.string(),
  puntos: z.array(z.string()),
});

/**
 * Modelos de Gemini a probar, en orden. Los "lite" y no uno más grande: en el
 * plan gratis respondieron en 1 a 3 segundos y armaron el punteo igual de bien
 * que los grandes, que tardaban 50 s o más.
 *
 * Hay un segundo modelo porque el plan gratis a veces contesta "demasiada
 * demanda" (503) o "límite por minuto" (429): en vez de fallar, se prueba con
 * el otro, que tiene su propio cupo.
 */
const MODELOS_GEMINI = [process.env.GEMINI_MODELO || "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

let gemini: GoogleGenAI | null = null;

async function conGemini(audio: File, obras: ObraParaIA[]) {
  gemini ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  const partes = [
    { text: 'Escuchá el audio adjunto. En "transcripcion" poné lo que dice, palabra por palabra.' },
    {
      // El audio pesa a lo sumo 4 MB (límite de la Server Action), muy por
      // debajo de lo que Gemini acepta adjunto en el mismo pedido.
      inlineData: {
        mimeType: audio.type.split(";")[0] || "audio/webm",
        data: Buffer.from(await audio.arrayBuffer()).toString("base64"),
      },
    },
  ];

  let ultimoError: unknown;
  for (const modelo of new Set(MODELOS_GEMINI)) {
    try {
      const respuesta = await gemini.models.generateContent({
        model: modelo,
        contents: [{ role: "user", parts: partes }],
        config: {
          systemInstruction: instrucciones(obras),
          responseMimeType: "application/json",
          responseJsonSchema: z.toJSONSchema(RespuestaGeminiSchema),
        },
      });
      const datos = RespuestaGeminiSchema.safeParse(JSON.parse(respuesta.text ?? "null"));
      if (!datos.success) throw new ErrorAsistente("La IA devolvió una respuesta que no se pudo leer.");
      return datos.data;
    } catch (error) {
      if (error instanceof ErrorAsistente) throw error;
      ultimoError = error;
      if (error instanceof ApiError && [429, 500, 503].includes(error.status)) {
        console.warn(`Gemini ${modelo} saturado (${error.status}), probando el siguiente`);
        continue;
      }
      break;
    }
  }

  console.error("Error de Gemini", ultimoError);
  if (ultimoError instanceof ApiError && [400, 401, 403].includes(ultimoError.status)) {
    throw new ErrorAsistente("La clave de Gemini no es válida o no tiene acceso al modelo.");
  }
  if (ultimoError instanceof ApiError && ultimoError.status === 429) {
    throw new ErrorAsistente("Se llegó al límite gratis de la IA por ahora.");
  }
  throw new ErrorAsistente("La IA no respondió.");
}

// ---------------------------------------------------------------------------
// Claude + OpenAI (opcional, si se cargan esas claves)
// ---------------------------------------------------------------------------

/**
 * Claude no recibe audio, así que la transcripción la hace la API de OpenAI.
 * Se llama con `fetch` en vez de sumar su librería: es un único POST.
 */
async function transcribirConOpenAI(audio: File): Promise<string> {
  const clave = process.env.OPENAI_API_KEY;
  if (!clave) throw new ErrorAsistente("Falta configurar la clave de transcripción (OPENAI_API_KEY).");

  const form = new FormData();
  form.append("file", audio, audio.name);
  form.append("model", process.env.TRANSCRIPCION_MODELO || "gpt-4o-mini-transcribe");
  form.append("language", "es");

  const respuesta = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${clave}` },
    body: form,
  });
  if (!respuesta.ok) {
    console.error("Error de transcripción", respuesta.status, await respuesta.text());
    throw new ErrorAsistente("No se pudo transcribir el audio.");
  }
  const datos = (await respuesta.json()) as { text?: string };
  return datos.text?.trim() ?? "";
}

const RespuestaClaudeSchema = z.object({ obra: z.string(), puntos: z.array(z.string()) });

let anthropic: Anthropic | null = null;

async function ordenarConClaude(transcripcion: string, obras: ObraParaIA[]) {
  anthropic ??= new Anthropic();
  try {
    const respuesta = await anthropic.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      // Si el modelo se niega por un falso positivo de sus filtros (textos de
      // obra que mencionan demoliciones, químicos, etc.), el servidor
      // reintenta solo con otro modelo.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(RespuestaClaudeSchema) },
      system: instrucciones(obras),
      messages: [{ role: "user", content: `Lo que dictó:\n${transcripcion}` }],
    });
    if (respuesta.stop_reason === "refusal" || !respuesta.parsed_output) {
      throw new ErrorAsistente("La IA no pudo ordenar este audio.");
    }
    return respuesta.parsed_output;
  } catch (error) {
    if (error instanceof ErrorAsistente) throw error;
    console.error("Error de Claude", error);
    throw new ErrorAsistente("La IA no respondió.");
  }
}
