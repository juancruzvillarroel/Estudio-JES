"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { verifySession } from "@/lib/dal";
import {
  aInstante,
  avisaATodos,
  claveDia,
  claveMes,
  cuandoEvento,
  eventoInclude,
  mapEvento,
  type EventoOpcion,
  type TipoEvento,
} from "@/lib/calendario";
import { EventoSchema, type EventoInput } from "@/lib/validations/evento";

type ActionResult =
  | { success: true; item: EventoOpcion }
  | { success: false; error: string };

/**
 * El calendario no tiene permiso de sección: lo ve y lo usa cualquiera que
 * entre al sistema, como Tareas, porque la idea es que todo el equipo esté al
 * tanto de la agenda.
 *
 * Se revalida el layout entero y no solo /calendario porque la campanita vive
 * en el layout (aparece en todas las páginas) y los próximos eventos en el
 * Inicio.
 */
function revalidar() {
  revalidatePath("/", "layout");
}

function urlDelEvento(inicio: Date) {
  return `/calendario?mes=${claveMes(claveDia(inicio))}`;
}

/**
 * A quién le llega el aviso de un evento: a los invitados o, si no invitaron a
 * nadie, a todo el equipo. Las vacaciones van siempre a todos: los
 * participantes son quienes se van, y lo que importa es que el resto lo sepa. Nunca a quien hizo el cambio, que ya lo sabe.
 */
async function destinatarios(
  participanteIds: string[],
  autorId: string,
  tipo: TipoEvento
): Promise<string[]> {
  const ids =
    participanteIds.length > 0 && !avisaATodos(tipo)
      ? participanteIds
      : (await prisma.user.findMany({ select: { id: true } })).map((u) => u.id);
  return Array.from(new Set(ids)).filter((id) => id !== autorId);
}

async function avisar(
  userIds: string[],
  texto: string,
  url: string | null,
  eventoId: string | null
) {
  if (userIds.length === 0) return;
  await prisma.notificacion.createMany({
    data: userIds.map((userId) => ({ userId, texto, url, eventoId })),
  });
}

function leerDatos(input: EventoInput) {
  const validado = EventoSchema.safeParse(input);
  if (!validado.success) {
    return {
      error: validado.error.issues[0]?.message ?? "Datos inválidos.",
    } as const;
  }
  const d = validado.data;
  return {
    datos: {
      titulo: d.titulo,
      tipo: d.tipo,
      todoElDia: d.todoElDia,
      inicio: aInstante(d.dia, d.todoElDia ? null : d.horaInicio),
      fin: d.todoElDia
        ? // Varios días: el último, al mediodía UTC como el inicio.
          d.diaFin && d.diaFin > d.dia
          ? aInstante(d.diaFin)
          : null
        : d.horaFin
          ? aInstante(d.dia, d.horaFin)
          : null,
      proyectoId: d.proyectoId || null,
    },
    participanteIds: Array.from(new Set(d.participanteIds)),
  } as const;
}

export async function crearEvento(input: EventoInput): Promise<ActionResult> {
  const session = await verifySession();
  const leido = leerDatos(input);
  if ("error" in leido) return { success: false, error: leido.error! };

  try {
    const evento = await prisma.evento.create({
      data: {
        ...leido.datos,
        creadoPorId: session.userId,
        participantes: { create: leido.participanteIds.map((userId) => ({ userId })) },
      },
      include: eventoInclude,
    });
    const item = mapEvento(evento);

    // El aviso es un extra: si falla, el evento igual quedó agendado y no
    // tiene sentido decirle al usuario que no se guardó.
    try {
      await avisar(
        await destinatarios(leido.participanteIds, session.userId, item.tipo),
        `${session.nombre} agendó "${item.titulo}" ${cuandoEvento(item)}.`,
        urlDelEvento(evento.inicio),
        evento.id
      );
    } catch (error) {
      console.error("crearEvento: aviso", error);
    }

    revalidar();
    return { success: true, item };
  } catch (error) {
    console.error("crearEvento", error);
    return { success: false, error: "No se pudo agendar el evento." };
  }
}

export async function actualizarEvento(id: string, input: EventoInput): Promise<ActionResult> {
  const session = await verifySession();
  const leido = leerDatos(input);
  if ("error" in leido) return { success: false, error: leido.error! };

  try {
    const anterior = await prisma.evento.findUnique({
      where: { id },
      include: { participantes: { select: { userId: true } } },
    });
    if (!anterior) return { success: false, error: "Ese evento ya no existe." };

    // Los invitados se reemplazan enteros: es una lista corta y el formulario
    // siempre manda la lista completa.
    const evento = await prisma.$transaction(async (tx) => {
      await tx.eventoParticipante.deleteMany({ where: { eventoId: id } });
      return tx.evento.update({
        where: { id },
        data: {
          ...leido.datos,
          participantes: { create: leido.participanteIds.map((userId) => ({ userId })) },
        },
        include: eventoInclude,
      });
    });
    const item = mapEvento(evento);

    // Solo se avisa si cambió algo que cambia la agenda de alguien: corregir
    // una letra del título no amerita un aviso a todo el equipo.
    const cambioFecha =
      anterior.inicio.getTime() !== evento.inicio.getTime() ||
      (anterior.fin?.getTime() ?? null) !== (evento.fin?.getTime() ?? null) ||
      anterior.todoElDia !== evento.todoElDia;
    const antes = anterior.participantes.map((p) => p.userId);
    const nuevos = leido.participanteIds.filter((uid) => !antes.includes(uid));

    try {
      if (cambioFecha) {
        // Les llega a los de antes y a los de ahora: al que sacaron también le
        // sirve saber que ya no tiene que ir. Si antes o ahora era de todo el
        // equipo, la lista vacía hace que les llegue a todos.
        const deTodos = antes.length === 0 || leido.participanteIds.length === 0;
        const todos = deTodos ? [] : [...antes, ...leido.participanteIds];
        await avisar(
          await destinatarios(todos, session.userId, item.tipo),
          `${session.nombre} cambió "${item.titulo}": ahora es ${cuandoEvento(item)}.`,
          urlDelEvento(evento.inicio),
          evento.id
        );
      } else if (nuevos.length > 0) {
        await avisar(
          nuevos.filter((uid) => uid !== session.userId),
          `${session.nombre} te sumó a "${item.titulo}", ${cuandoEvento(item)}.`,
          urlDelEvento(evento.inicio),
          evento.id
        );
      }
    } catch (error) {
      console.error("actualizarEvento: aviso", error);
    }

    revalidar();
    return { success: true, item };
  } catch (error) {
    console.error("actualizarEvento", error);
    return { success: false, error: "No se pudo guardar el evento." };
  }
}

export async function eliminarEvento(id: string): Promise<{ success?: boolean; error?: string }> {
  const session = await verifySession();
  try {
    const evento = await prisma.evento.findUnique({
      where: { id },
      include: eventoInclude,
    });
    if (!evento) return { success: true };
    const item = mapEvento(evento);

    await prisma.evento.delete({ where: { id } });

    // Si el evento todavía no pasó, a los que lo tenían agendado les sirve
    // enterarse de que se cayó. Los avisos viejos quedan, sin el vínculo.
    if (evento.inicio.getTime() > Date.now()) {
      try {
        await avisar(
          await destinatarios(
            item.participantes.map((p) => p.id),
            session.userId,
            item.tipo
          ),
          `${session.nombre} canceló "${item.titulo}" ${cuandoEvento(item)}.`,
          null,
          null
        );
      } catch (error) {
        console.error("eliminarEvento: aviso", error);
      }
    }

    revalidar();
    return { success: true };
  } catch (error) {
    console.error("eliminarEvento", error);
    return { error: "No se pudo eliminar el evento." };
  }
}

/** Abrir la campanita deja todo lo que se ve como leído. */
export async function marcarNotificacionesLeidas(): Promise<{ success: boolean }> {
  const session = await verifySession();
  try {
    await prisma.notificacion.updateMany({
      where: { userId: session.userId, leida: false },
      data: { leida: true },
    });
  } catch (error) {
    console.error("marcarNotificacionesLeidas", error);
    return { success: false };
  }
  revalidar();
  return { success: true };
}
