"use server";

import { put } from "@vercel/blob";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { verifySession } from "@/lib/dal";
import { diaHoyArgentina } from "@/lib/facturas";
import { ErrorAsistente, procesarConIA, type MinutaOrdenada } from "@/lib/ia-minutas";
import {
  CLAVES_TIPO_PUNTO,
  fechaMinutaADate,
  mapMinuta,
  minutaInclude,
  type MinutaOpcion,
} from "@/lib/minutas";

/**
 * Las minutas, igual que las tareas, no tienen permiso de sección propio: las
 * carga y las ve cualquiera del equipo, porque cualquiera puede salir de una
 * obra con algo para contar. Por eso todas las acciones piden solo
 * `verifySession`.
 */

/** Las minutas se ven en /minutas y en la portada de cada obra. */
function revalidar(proyectoId: string) {
  revalidatePath("/minutas");
  revalidatePath(`/proyectos/${proyectoId}`);
}

// El audio llega por la Server Action, que acepta hasta 4 MB (ver
// next.config.ts). La grabadora del asistente graba a ~24 kbps, así que eso
// alcanza para más de 15 minutos; el límite de la pantalla es 10.
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;

export type ProcesarResult =
  | {
      success: true;
      /** Lo que se escribió o la transcripción del audio. */
      texto: string;
      audioUrl: string | null;
      ordenada: MinutaOrdenada;
      /** Para avisar, por ejemplo, que se ordenó sin IA. */
      aviso?: string;
    }
  | { success: false; error: string; texto?: string; audioUrl?: string | null };

/**
 * Primer paso del asistente: recibe el texto o el audio, transcribe si hace
 * falta y le pide a Claude que lo ordene en puntos. No guarda nada en la
 * base: el resultado vuelve a la pantalla para que la persona lo revise y lo
 * corrija antes de confirmarlo con `guardarMinuta`.
 *
 * Si la transcripción salió bien pero falló el ordenado, igual se devuelven el
 * texto y el audio, para no obligar a grabar de nuevo: la persona puede
 * cargar los puntos a mano con el texto a la vista.
 */
export async function procesarMinuta(formData: FormData): Promise<ProcesarResult> {
  await verifySession();

  const proyectoId = String(formData.get("proyectoId") ?? "");
  const fecha = String(formData.get("fecha") ?? "") || diaHoyArgentina();
  const textoEscrito = String(formData.get("texto") ?? "").trim();
  const audio = formData.get("audio");

  const proyecto = await prisma.proyecto.findUnique({
    where: { id: proyectoId },
    select: { nombre: true },
  });
  if (!proyecto) return { success: false, error: "Elegí la obra a la que corresponde la minuta." };

  const conAudio = audio instanceof File && audio.size > 0 ? audio : null;
  if (!conAudio && !textoEscrito) {
    return { success: false, error: "Grabá un audio o escribí algo para anotar." };
  }
  if (conAudio && conAudio.size > MAX_AUDIO_BYTES) {
    return { success: false, error: "El audio es demasiado largo. Grabá tramos de hasta 10 minutos." };
  }

  let audioUrl: string | null = null;
  try {
    if (conAudio) {
      // Se sube antes de mandarlo a la IA: si la IA falla, el audio igual
      // queda guardado y no se pierde lo que se dictó.
      const blob = await put(`minutas/${crypto.randomUUID()}-${conAudio.name}`, conAudio, {
        access: "public",
      });
      audioUrl = blob.url;
    }

    const r = await procesarConIA({ texto: textoEscrito, audio: conAudio, obra: proyecto.nombre, fecha });
    return { success: true, texto: r.texto, audioUrl, ordenada: r.ordenada, aviso: r.aviso };
  } catch (error) {
    const mensaje =
      error instanceof ErrorAsistente ? error.message : "Algo salió mal al procesar la minuta. Probá de nuevo.";
    if (!(error instanceof ErrorAsistente)) console.error("Error al procesar la minuta", error);
    return { success: false, error: mensaje, texto: textoEscrito || undefined, audioUrl };
  }
}

const GuardarSchema = z.object({
  proyectoId: z.string().min(1, "Elegí la obra."),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha no es válida."),
  titulo: z.string().trim().min(1, "Poné un título a la minuta.").max(200),
  textoOriginal: z.string().nullable(),
  // Solo se aceptan audios subidos por `procesarMinuta` al Blob del sistema.
  audioUrl: z
    .string()
    .url()
    .refine((u) => new URL(u).hostname.endsWith(".blob.vercel-storage.com"), "El audio no es válido.")
    .nullable(),
  puntos: z
    .array(z.object({ tipo: z.enum(CLAVES_TIPO_PUNTO), texto: z.string().trim().min(1) }))
    .min(1, "La minuta necesita al menos un punto."),
});

export type GuardarMinutaInput = z.input<typeof GuardarSchema>;

export type MinutaResult = { success: true; item: MinutaOpcion } | { success: false; error: string };

export async function guardarMinuta(input: GuardarMinutaInput): Promise<MinutaResult> {
  const session = await verifySession();

  const datos = GuardarSchema.safeParse({
    ...input,
    // Los renglones vacíos se descartan acá y no en la pantalla, así un punto
    // que quedó a medio borrar no frena el guardado.
    puntos: input.puntos.filter((p) => p.texto.trim()),
  });
  if (!datos.success) return { success: false, error: datos.error.issues[0]?.message ?? "Datos inválidos." };
  const { proyectoId, fecha, titulo, textoOriginal, audioUrl, puntos } = datos.data;

  const existe = await prisma.proyecto.count({ where: { id: proyectoId } });
  if (!existe) return { success: false, error: "La obra elegida ya no existe." };

  const minuta = await prisma.minuta.create({
    data: {
      proyectoId,
      fecha: fechaMinutaADate(fecha),
      titulo,
      textoOriginal: textoOriginal?.trim() || null,
      audioUrl,
      autorId: session.userId,
      puntos: { create: puntos.map((p, orden) => ({ tipo: p.tipo, texto: p.texto, orden })) },
    },
    include: minutaInclude,
  });

  revalidar(proyectoId);
  return { success: true, item: mapMinuta(minuta) };
}

/**
 * Solo quien la cargó o un administrador puede borrar una minuta: es el
 * registro de lo que pasó en la obra y no conviene que cualquiera lo toque.
 */
export async function eliminarMinuta(
  id: string
): Promise<{ success: true } | { success: false; error: string }> {
  const session = await verifySession();

  const minuta = await prisma.minuta.findUnique({ where: { id }, select: { proyectoId: true, autorId: true } });
  if (!minuta) return { success: false, error: "La minuta ya no existe." };
  if (!session.esAdmin && minuta.autorId !== session.userId) {
    return { success: false, error: "Solo quien cargó la minuta o un administrador puede borrarla." };
  }

  await prisma.minuta.delete({ where: { id } });
  revalidar(minuta.proyectoId);
  return { success: true };
}
