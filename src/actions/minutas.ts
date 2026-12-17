"use server";

import { put } from "@vercel/blob";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { verifySession } from "@/lib/dal";
import { diaHoyArgentina } from "@/lib/facturas";
import { ErrorAsistente, procesarAudio } from "@/lib/ia-minutas";
import {
  CLAVES_CATEGORIA,
  fechaMinutaADate,
  mapMinuta,
  minutaInclude,
  renglonesDeNota,
  type MinutaOpcion,
} from "@/lib/minutas";

/**
 * Las minutas, igual que las tareas, no tienen permiso de sección propio: las
 * carga y las ve cualquiera del equipo, porque cualquiera puede salir de una
 * obra con algo para contar. Por eso todas las acciones piden solo
 * `verifySession`.
 */

/** Las minutas se ven en /minutas y en la portada de cada obra. */
function revalidar(proyectoId: string | null) {
  revalidatePath("/minutas");
  if (proyectoId) revalidatePath(`/proyectos/${proyectoId}`);
}

// El audio llega por la Server Action, que acepta hasta 4 MB (ver
// next.config.ts). La burbuja graba a ~24 kbps, así que eso alcanza para más
// de 15 minutos; la grabación se corta a los 10.
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;

export type AudioResult =
  | {
      success: true;
      item: MinutaOpcion;
      /** Si la IA no pudo procesar el audio: se guardó igual, sin punteo. */
      aviso?: string;
    }
  | { success: false; error: string };

/**
 * Lo que dispara la burbuja del micrófono: recibe el audio y lo deja
 * guardado como minuta, sin pedir nada más. La IA reconoce la obra que se
 * nombra y arma el punteo; la fecha es la de hoy.
 *
 * Si la IA no reconoce la obra o directamente falla, la minuta se guarda
 * igual (sin obra, o sin punteo pero con el audio) para no perder lo que se
 * dictó: desde /minutas se escucha y se completa a mano.
 */
export async function guardarMinutaPorAudio(formData: FormData): Promise<AudioResult> {
  const session = await verifySession();

  const audio = formData.get("audio");
  if (!(audio instanceof File) || audio.size === 0) {
    return { success: false, error: "No llegó ningún audio." };
  }
  if (audio.size > MAX_AUDIO_BYTES) {
    return { success: false, error: "El audio es demasiado largo. Grabá tramos de hasta 10 minutos." };
  }

  let audioUrl: string;
  try {
    const blob = await put(`minutas/${crypto.randomUUID()}-${audio.name}`, audio, { access: "public" });
    audioUrl = blob.url;
  } catch (error) {
    console.error("No se pudo guardar el audio", error);
    return { success: false, error: "No se pudo guardar el audio. Revisá la conexión y probá de nuevo." };
  }

  // Todas las obras, no solo las activas: también se habla de obras
  // terminadas (un reclamo, una garantía).
  const obras = await prisma.proyecto.findMany({
    select: { id: true, nombre: true, barrio: true, direccion: true },
    orderBy: { nombre: "asc" },
  });

  let proyectoId: string | null = null;
  let transcripcion: string | null = null;
  let puntos: string[] = [];
  let aviso: string | undefined;
  try {
    const r = await procesarAudio({ audio, obras });
    ({ proyectoId, transcripcion, puntos } = r);
    if (!proyectoId) aviso = "No reconocí la obra en el audio: asignala desde Minutas.";
  } catch (error) {
    const motivo = error instanceof ErrorAsistente ? error.message : "La IA no respondió.";
    if (!(error instanceof ErrorAsistente)) console.error("Error al procesar el audio", error);
    aviso = `${motivo} El audio quedó guardado en Minutas para completarlo a mano.`;
  }

  const minuta = await prisma.minuta.create({
    data: {
      proyectoId,
      fecha: fechaMinutaADate(diaHoyArgentina()),
      categoria: "OBRA",
      textoOriginal: transcripcion || null,
      audioUrl,
      autorId: session.userId,
      puntos: { create: puntos.map((texto, orden) => ({ texto, orden })) },
    },
    include: minutaInclude,
  });

  revalidar(proyectoId);
  return { success: true, item: mapMinuta(minuta), aviso };
}

const NotaSchema = z.object({
  proyectoId: z.string().min(1, "Elegí la obra."),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha no es válida."),
  categoria: z.enum(CLAVES_CATEGORIA),
  texto: z.string(),
});

export type NotaInput = z.input<typeof NotaSchema>;

export type MinutaResult = { success: true; item: MinutaOpcion } | { success: false; error: string };

/** La carga manual desde /minutas o desde la sección de una obra. */
export async function crearNotaMinuta(input: NotaInput): Promise<MinutaResult> {
  const session = await verifySession();

  const datos = NotaSchema.safeParse(input);
  if (!datos.success) return { success: false, error: datos.error.issues[0]?.message ?? "Datos inválidos." };
  const { proyectoId, fecha, categoria, texto } = datos.data;

  const renglones = renglonesDeNota(texto);
  if (renglones.length === 0) return { success: false, error: "Escribí la nota." };

  const existe = await prisma.proyecto.count({ where: { id: proyectoId } });
  if (!existe) return { success: false, error: "La obra elegida ya no existe." };

  const minuta = await prisma.minuta.create({
    data: {
      proyectoId,
      fecha: fechaMinutaADate(fecha),
      categoria,
      autorId: session.userId,
      puntos: { create: renglones.map((texto, orden) => ({ texto, orden })) },
    },
    include: minutaInclude,
  });

  revalidar(proyectoId);
  return { success: true, item: mapMinuta(minuta) };
}

/**
 * Para las minutas por audio en las que la IA no reconoció la obra (o la
 * reconoció mal): cualquiera del equipo la puede asignar o corregir.
 */
export async function asignarObraMinuta(id: string, proyectoId: string): Promise<MinutaResult> {
  await verifySession();

  const [minuta, existe] = await Promise.all([
    prisma.minuta.findUnique({ where: { id }, select: { proyectoId: true } }),
    prisma.proyecto.count({ where: { id: proyectoId } }),
  ]);
  if (!minuta) return { success: false, error: "La minuta ya no existe." };
  if (!existe) return { success: false, error: "La obra elegida ya no existe." };

  const actualizada = await prisma.minuta.update({
    where: { id },
    data: { proyectoId },
    include: minutaInclude,
  });

  revalidar(minuta.proyectoId);
  revalidar(proyectoId);
  return { success: true, item: mapMinuta(actualizada) };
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
