import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { ApiError, GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { CLAVES_TIPO_PUNTO, ordenarSinIA, type TipoPunto } from "@/lib/minutas";

/**
 * La parte "inteligente" del asistente de minutas: pasar el audio a texto y
 * ordenar lo que se contó en puntos. Va del lado del servidor porque usa
 * claves secretas que no pueden llegar al navegador.
 *
 * Usa el primer proveedor que tenga clave cargada, en este orden:
 *
 *   1. Gemini (GEMINI_API_KEY). Es el que usa el estudio: tiene un plan
 *      gratuito que alcanza de sobra para el equipo y escucha el audio
 *      directamente, así que transcribe y ordena en una sola llamada.
 *   2. Claude (ANTHROPIC_API_KEY), con OpenAI (OPENAI_API_KEY) para los
 *      audios, porque Claude no recibe audio. Queda por si algún día se
 *      prefiere pagar por más calidad o privacidad: alcanza con cargar las
 *      claves, sin tocar código.
 *   3. Sin IA: el texto se separa en oraciones y se clasifica por palabras
 *      clave (`ordenarSinIA`). Los audios, en ese caso, no se pueden procesar.
 *
 * Si la IA falla con un texto escrito, se cae al modo sin IA en vez de dar
 * error: la persona igual revisa los puntos antes de guardar.
 */

export type MinutaOrdenada = { titulo: string; puntos: { tipo: TipoPunto; texto: string }[] };

export type ResultadoIA = {
  /** Lo escrito más la transcripción del audio, si hubo. */
  texto: string;
  ordenada: MinutaOrdenada;
  /** Aviso para mostrar cuando se usó el modo sin IA o hubo algo raro. */
  aviso?: string;
};

/**
 * Error con un mensaje ya listo para mostrarle al usuario. Las Server Actions
 * lo atrapan y lo devuelven como `{ success: false, error }`; cualquier otro
 * error se reemplaza por uno genérico para no filtrar detalles internos.
 */
export class ErrorAsistente extends Error {}

export async function procesarConIA({
  texto,
  audio,
  obra,
  fecha,
}: {
  texto: string;
  audio: File | null;
  obra: string;
  fecha: string;
}): Promise<ResultadoIA> {
  if (process.env.GEMINI_API_KEY) {
    try {
      return await conGemini({ texto, audio, obra, fecha });
    } catch (error) {
      return respaldoSinIA(texto, audio, error);
    }
  }

  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const transcripcion = audio ? await transcribirConOpenAI(audio) : "";
      const completo = unir(texto, transcripcion);
      return { texto: completo, ordenada: await ordenarConClaude({ texto: completo, obra, fecha }) };
    } catch (error) {
      return respaldoSinIA(texto, audio, error);
    }
  }

  if (audio) {
    throw new ErrorAsistente(
      "No hay ninguna IA configurada para escuchar audios. Escribilo o dictalo con el micrófono del teclado."
    );
  }
  return { texto, ordenada: ordenarSinIA(texto) };
}

function unir(...partes: string[]) {
  return partes.map((p) => p.trim()).filter(Boolean).join("\n\n");
}

/**
 * Cuando la IA falla: con texto escrito se ordena por palabras clave y se
 * avisa; con audio no hay de dónde sacar el texto, así que se informa el error
 * (el audio ya quedó guardado y se puede volver a intentar).
 */
function respaldoSinIA(texto: string, audio: File | null, error: unknown): ResultadoIA {
  const mensaje = error instanceof ErrorAsistente ? error.message : "La IA no respondió.";
  if (!(error instanceof ErrorAsistente)) console.error("Error de IA en minutas", error);
  if (audio || !texto.trim()) throw new ErrorAsistente(`${mensaje} Probá de nuevo en un rato o escribilo.`);
  return {
    texto,
    ordenada: ordenarSinIA(texto),
    aviso: `${mensaje} Ordené los puntos sin IA: revisá los tipos antes de guardar.`,
  };
}

// ---------------------------------------------------------------------------
// Instrucciones (las mismas para cualquier proveedor)
// ---------------------------------------------------------------------------

const INSTRUCCIONES = `Sos el asistente de minutas de obra de un estudio de arquitectura de Buenos Aires.
Te llega lo que un integrante del equipo dictó, grabó o escribió al salir de una visita de obra. Tu trabajo es pasarlo en limpio como una minuta de puntos cortos, sin inventar nada.

Clasificá cada punto en uno de estos tipos:
- AVANCE: trabajo hecho o estado de la obra ("Se terminó el hormigonado de la losa del 3er piso").
- DECISION: algo que se resolvió o se acordó ("Se cambia el porcelanato del baño principal por uno de 60x60").
- PENDIENTE: algo que hay que hacer, pedir o revisar. Si se nombra a un responsable o un plazo, incluilo en el texto ("Pedir a Juan el plano de carpinterías antes del viernes").
- NOTA: cualquier otro dato que vale la pena registrar (clima, visitas, observaciones).

Reglas:
- Un hecho por punto, en una oración clara en español rioplatense, impersonal ("Se coloca", "Falta", "Hay que").
- No agregues datos que no estén en lo que se contó. Si algo es ambiguo, dejalo como lo dijo la persona.
- Sacá muletillas, repeticiones y correcciones del dictado ("eh", "o sea", "no, perdón").
- Mantené medidas, cantidades, nombres de gremios y de personas tal como se dijeron.
- El título es un resumen de hasta 8 palabras de lo más importante de la visita, sin punto final.
- Si no hay nada para anotar, devolvé una lista de puntos vacía.`;

const PuntoSchema = z.object({ tipo: z.enum(CLAVES_TIPO_PUNTO), texto: z.string() });

function limpiar(o: { titulo: string; puntos: { tipo: TipoPunto; texto: string }[] }): MinutaOrdenada {
  return {
    titulo: o.titulo.trim().replace(/\.$/, ""),
    puntos: o.puntos.map((p) => ({ tipo: p.tipo, texto: p.texto.trim() })).filter((p) => p.texto),
  };
}

// ---------------------------------------------------------------------------
// Gemini
// ---------------------------------------------------------------------------

// Además de los puntos, se le pide la transcripción literal del audio: queda
// guardada como respaldo, igual que con los otros proveedores.
const RespuestaGeminiSchema = z.object({
  transcripcion: z.string(),
  titulo: z.string(),
  puntos: z.array(PuntoSchema),
});

let gemini: GoogleGenAI | null = null;

async function conGemini({
  texto,
  audio,
  obra,
  fecha,
}: {
  texto: string;
  audio: File | null;
  obra: string;
  fecha: string;
}): Promise<ResultadoIA> {
  gemini ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  const partes: { text?: string; inlineData?: { mimeType: string; data: string } }[] = [
    {
      text: [
        `Obra: ${obra}`,
        `Fecha de la visita: ${fecha}`,
        texto.trim() ? `Lo que escribió:\n${texto.trim()}` : "",
        audio
          ? 'Además grabó el audio adjunto. En "transcripcion" poné lo que dice el audio, palabra por palabra.'
          : 'No hay audio: dejá "transcripcion" vacío.',
      ]
        .filter(Boolean)
        .join("\n\n"),
    },
  ];
  if (audio) {
    // El audio pesa a lo sumo 4 MB (límite de la Server Action), muy por
    // debajo de lo que Gemini acepta adjunto en el mismo pedido, así que no
    // hace falta subirlo antes por separado.
    partes.push({
      inlineData: {
        mimeType: audio.type.split(";")[0] || "audio/webm",
        data: Buffer.from(await audio.arrayBuffer()).toString("base64"),
      },
    });
  }

  try {
    const respuesta = await generarConRespaldo(gemini, partes);
    const datos = RespuestaGeminiSchema.safeParse(JSON.parse(respuesta.text ?? "null"));
    if (!datos.success) throw new ErrorAsistente("La IA devolvió una respuesta que no se pudo leer.");
    const { transcripcion, ...ordenada } = datos.data;
    if (audio && !transcripcion.trim() && !texto.trim()) {
      throw new ErrorAsistente("El audio quedó vacío: no se escuchó nada para anotar.");
    }
    return { texto: unir(texto, transcripcion), ordenada: limpiar(ordenada) };
  } catch (error) {
    if (error instanceof ErrorAsistente) throw error;
    if (error instanceof ApiError) {
      console.error("Error de Gemini", error.status, error.message);
      if (error.status === 429) {
        throw new ErrorAsistente("Se llegó al límite gratis de la IA por hoy (o por este minuto).");
      }
      if (error.status === 400 || error.status === 401 || error.status === 403) {
        throw new ErrorAsistente("La clave de Gemini no es válida o no tiene acceso a ese modelo.");
      }
    }
    throw error;
  }
}

/**
 * Modelos de Gemini a probar, en orden. Los "lite" y no uno más grande: en el
 * plan gratis respondieron en 1 o 2 segundos y ordenaron igual de bien que los
 * grandes, que tardaban 50 s o más. Con alguien esperando en la vereda de la
 * obra, la velocidad manda.
 *
 * Hay un segundo modelo porque el plan gratis a veces contesta "demasiada
 * demanda" (503) o "límite por minuto" (429): en vez de hacer esperar o dar
 * error, se prueba con el otro, que tiene su propio cupo.
 */
const MODELOS_GEMINI = [process.env.GEMINI_MODELO || "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

async function generarConRespaldo(
  cliente: GoogleGenAI,
  partes: { text?: string; inlineData?: { mimeType: string; data: string } }[]
) {
  let ultimoError: unknown;
  for (const modelo of new Set(MODELOS_GEMINI)) {
    try {
      return await cliente.models.generateContent({
        model: modelo,
        contents: [{ role: "user", parts: partes }],
        config: {
          systemInstruction: INSTRUCCIONES,
          responseMimeType: "application/json",
          responseJsonSchema: z.toJSONSchema(RespuestaGeminiSchema),
        },
      });
    } catch (error) {
      ultimoError = error;
      const saturado = error instanceof ApiError && [429, 500, 503].includes(error.status);
      if (!saturado) throw error;
      console.warn(`Gemini ${modelo} saturado (${(error as ApiError).status}), probando el siguiente`);
    }
  }
  throw ultimoError;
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
  if (!clave) {
    throw new ErrorAsistente("Falta configurar la clave de transcripción (OPENAI_API_KEY).");
  }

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
  const texto = datos.text?.trim() ?? "";
  if (!texto) throw new ErrorAsistente("El audio quedó vacío: no se escuchó nada para anotar.");
  return texto;
}

const MinutaOrdenadaSchema = z.object({ titulo: z.string(), puntos: z.array(PuntoSchema) });

let anthropic: Anthropic | null = null;

async function ordenarConClaude({
  texto,
  obra,
  fecha,
}: {
  texto: string;
  obra: string;
  fecha: string;
}): Promise<MinutaOrdenada> {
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
      output_config: { effort: "low", format: betaZodOutputFormat(MinutaOrdenadaSchema) },
      system: [{ type: "text", text: INSTRUCCIONES, cache_control: { type: "ephemeral" } }],
      messages: [
        { role: "user", content: `Obra: ${obra}\nFecha de la visita: ${fecha}\n\nLo que contó:\n${texto}` },
      ],
    });
    if (respuesta.stop_reason === "refusal" || !respuesta.parsed_output) {
      throw new ErrorAsistente("La IA no pudo ordenar este texto.");
    }
    return limpiar(respuesta.parsed_output);
  } catch (error) {
    if (error instanceof ErrorAsistente) throw error;
    if (error instanceof Anthropic.AuthenticationError) {
      throw new ErrorAsistente("La clave de Claude no es válida.");
    }
    if (error instanceof Anthropic.RateLimitError) {
      throw new ErrorAsistente("La IA está saturada en este momento.");
    }
    throw error;
  }
}
