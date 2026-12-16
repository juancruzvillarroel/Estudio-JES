import type { Prisma } from "@/generated/prisma/client";

/**
 * Lógica del calendario: tipos de evento, conversión de fechas y quién ve qué.
 *
 * Todo lo que es "qué día es" se resuelve en la hora de Buenos Aires, no en la
 * del servidor (Vercel corre en UTC) ni en la del navegador: una reunión a las
 * 22 hs no puede aparecer al día siguiente porque la página se armó en otro
 * huso. Argentina no tiene horario de verano, así que el corrimiento es fijo.
 */

export const ZONA_HORARIA = "America/Argentina/Buenos_Aires";
const OFFSET_ARGENTINA = "-03:00";

export type TipoEvento =
  | "REUNION"
  | "HORMIGONADO"
  | "ENTREGA_MATERIALES"
  | "INSPECCION"
  | "VACACIONES"
  | "OTRO";

/** Los tipos que ocupan días enteros siempre: no tienen hora. */
export const TIPOS_SIN_HORA: TipoEvento[] = ["VACACIONES"];

/**
 * Cada tipo con su nombre y su color. Las clases van escritas enteras (y no
 * armadas con el nombre del color) para que Tailwind las encuentre al compilar.
 */
export const TIPOS_EVENTO: {
  value: TipoEvento;
  label: string;
  /** Fondo suave + texto, para las pastillas del calendario. */
  pastilla: string;
  /** Color pleno, para el puntito de las listas. */
  punto: string;
}[] = [
  {
    value: "REUNION",
    label: "Reunión",
    pastilla: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
    punto: "bg-sky-500",
  },
  {
    value: "HORMIGONADO",
    label: "Llenado de hormigón",
    pastilla: "bg-stone-200 text-stone-900 dark:bg-stone-800 dark:text-stone-100",
    punto: "bg-stone-500",
  },
  {
    value: "ENTREGA_MATERIALES",
    label: "Entrega de materiales",
    pastilla: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
    punto: "bg-amber-500",
  },
  {
    value: "INSPECCION",
    label: "Inspección",
    pastilla: "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200",
    punto: "bg-violet-500",
  },
  {
    value: "VACACIONES",
    label: "Vacaciones",
    pastilla: "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200",
    punto: "bg-rose-500",
  },
  {
    value: "OTRO",
    label: "Otro",
    pastilla: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
    punto: "bg-emerald-500",
  },
];

export const TIPO_EVENTO_POR_VALOR = Object.fromEntries(
  TIPOS_EVENTO.map((t) => [t.value, t])
) as Record<TipoEvento, (typeof TIPOS_EVENTO)[number]>;

export const TIPO_EVENTO_LABELS = Object.fromEntries(
  TIPOS_EVENTO.map((t) => [t.value, t.label])
) as Record<TipoEvento, string>;

export type EventoOpcion = {
  id: string;
  titulo: string;
  tipo: TipoEvento;
  /** ISO. */
  inicio: string;
  fin: string | null;
  todoElDia: boolean;
  proyectoId: string | null;
  proyectoNombre: string | null;
  /** Vacío = de todo el equipo. */
  participantes: { id: string; nombre: string }[];
  creadoPorNombre: string;
};

export const eventoInclude = {
  proyecto: { select: { nombre: true } },
  creadoPor: { select: { nombre: true } },
  participantes: { include: { user: { select: { id: true, nombre: true } } } },
} satisfies Prisma.EventoInclude;

type EventoConInclude = Prisma.EventoGetPayload<{ include: typeof eventoInclude }>;

export function mapEvento(e: EventoConInclude): EventoOpcion {
  return {
    id: e.id,
    titulo: e.titulo,
    tipo: e.tipo,
    inicio: e.inicio.toISOString(),
    fin: e.fin?.toISOString() ?? null,
    todoElDia: e.todoElDia,
    proyectoId: e.proyectoId,
    proyectoNombre: e.proyecto?.nombre ?? null,
    participantes: e.participantes
      .map((p) => p.user)
      .sort((a, b) => a.nombre.localeCompare(b.nombre)),
    creadoPorNombre: e.creadoPor.nombre,
  };
}

/**
 * Los eventos que le tocan a una persona: los que la invitan, los de todo el
 * equipo (sin participantes) y las vacaciones de cualquiera, que a todos les
 * sirve saber quién no está. Para el Inicio y la campanita; el calendario
 * completo muestra todo igual, porque la idea es que el equipo vea la agenda
 * entera.
 */
export function filtroEventosDe(userId: string): Prisma.EventoWhereInput {
  return {
    OR: [
      { participantes: { some: { userId } } },
      { participantes: { none: {} } },
      { tipo: "VACACIONES" },
    ],
  };
}

/** Si el aviso de este evento va a todo el equipo aunque tenga participantes. */
export function avisaATodos(tipo: TipoEvento): boolean {
  return tipo === "VACACIONES";
}

// ---------------------------------------------------------------------------
// Fechas
// ---------------------------------------------------------------------------

const PARTES_DIA = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA_HORARIA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const PARTES_HORA = new Intl.DateTimeFormat("en-GB", {
  timeZone: ZONA_HORARIA,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "2026-12-16": el día en Buenos Aires de un instante. Sirve de clave para agrupar. */
export function claveDia(fecha: Date | string): string {
  return PARTES_DIA.format(typeof fecha === "string" ? new Date(fecha) : fecha);
}

/** "09:30" en Buenos Aires. */
export function horaDe(fecha: Date | string): string {
  return PARTES_HORA.format(typeof fecha === "string" ? new Date(fecha) : fecha);
}

/**
 * El instante que corresponde a un día y una hora escritos en Buenos Aires.
 * Sin hora (todo el día), el mediodía UTC: la convención del sistema para las
 * fechas de calendario (ver src/lib/facturas.ts), que cae el mismo día en
 * cualquier huso del continente.
 */
export function aInstante(dia: string, hora?: string | null): Date {
  if (!hora) return new Date(`${dia}T12:00:00Z`);
  return new Date(`${dia}T${hora}:00${OFFSET_ARGENTINA}`);
}

/** Suma días a una clave "AAAA-MM-DD" sin pasar por husos horarios. */
export function sumarDias(dia: string, dias: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** 0 = lunes … 6 = domingo, que es como arranca la semana en el calendario. */
export function diaDeLaSemana(dia: string): number {
  return (new Date(`${dia}T12:00:00Z`).getUTCDay() + 6) % 7;
}

/** El lunes de la semana de ese día (la semana del calendario arranca el lunes). */
export function lunesDe(dia: string): string {
  return sumarDias(dia, -diaDeLaSemana(dia));
}

export function esClaveDia(valor: string | undefined): valor is string {
  return !!valor && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(valor);
}

/** Cómo se mira el calendario: el mes entero, una semana o solo de lunes a viernes. */
export type VistaCalendario = "mes" | "semana" | "laboral";

export function esVista(valor: string | undefined): valor is VistaCalendario {
  return valor === "mes" || valor === "semana" || valor === "laboral";
}

/** "2026-12" del mes que contiene a ese día. */
export function claveMes(dia: string): string {
  return dia.slice(0, 7);
}

export function esClaveMes(valor: string | undefined): valor is string {
  return !!valor && /^\d{4}-(0[1-9]|1[0-2])$/.test(valor);
}

export function sumarMeses(mes: string, meses: number): string {
  const [anio, m] = mes.split("-").map(Number);
  const total = anio * 12 + (m - 1) + meses;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/**
 * Los días que muestra la grilla de un mes: semanas completas de lunes a
 * domingo, con los días del mes anterior y el siguiente que hagan falta para
 * llenar la primera y la última fila.
 */
export function diasDeLaGrilla(mes: string): string[] {
  const primero = `${mes}-01`;
  const desde = sumarDias(primero, -diaDeLaSemana(primero));
  const ultimo = sumarDias(`${sumarMeses(mes, 1)}-01`, -1);
  const hasta = sumarDias(ultimo, 6 - diaDeLaSemana(ultimo));

  const dias: string[] = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) dias.push(d);
  return dias;
}

/**
 * Desde y hasta (instantes) para pedirle a la base los eventos de esos días:
 * de la medianoche de Buenos Aires del primero a la del día siguiente al
 * último. Así entra una reunión a las 23 hs (que en UTC ya es otro día) y
 * también los de todo el día, guardados al mediodía UTC, que caen adentro.
 */
export function rangoDeDias(desde: string, hasta: string): { gte: Date; lt: Date } {
  return {
    gte: aInstante(desde, "00:00"),
    lt: aInstante(sumarDias(hasta, 1), "00:00"),
  };
}

const NOMBRE_MES = new Intl.DateTimeFormat("es-AR", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});

/** "diciembre de 2026". */
export function nombreMes(mes: string): string {
  return NOMBRE_MES.format(new Date(`${mes}-15T12:00:00Z`));
}

const SOLO_MES = new Intl.DateTimeFormat("es-AR", { timeZone: "UTC", month: "long" });

/** "diciembre", sin el año: en el calendario el año va aparte, arriba. */
export function soloNombreMes(mes: string): string {
  return SOLO_MES.format(new Date(`${mes}-15T12:00:00Z`));
}

const DIA_LARGO = new Intl.DateTimeFormat("es-AR", {
  timeZone: "UTC",
  weekday: "long",
  day: "numeric",
  month: "long",
});

/** "miércoles 16 de diciembre", a partir de una clave de día. */
export function nombreDia(dia: string): string {
  return DIA_LARGO.format(new Date(`${dia}T12:00:00Z`));
}

/**
 * Los días que ocupa un evento. Uno con hora ocupa solo el suyo; uno de todo
 * el día con `fin` va del primero al último, ambos incluidos (vacaciones).
 */
export function diasDelEvento(e: Pick<EventoOpcion, "inicio" | "fin" | "todoElDia">): string[] {
  const desde = claveDia(e.inicio);
  if (!e.todoElDia || !e.fin) return [desde];
  const hasta = claveDia(e.fin);
  const dias: string[] = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) dias.push(d);
  return dias;
}

/** "del 22 de diciembre al 5 de enero" o "22 de diciembre" para los de varios días. */
function rangoCorto(e: Pick<EventoOpcion, "inicio" | "fin" | "todoElDia">): string | null {
  const dias = diasDelEvento(e);
  if (dias.length < 2) return null;
  return `del ${DIA_CORTO.format(new Date(`${dias[0]}T12:00:00Z`))} al ${DIA_CORTO.format(new Date(`${dias[dias.length - 1]}T12:00:00Z`))}`;
}

const DIA_CORTO = new Intl.DateTimeFormat("es-AR", {
  timeZone: "UTC",
  day: "numeric",
  month: "long",
});

/** "09:30 – 11:00", "09:30", "Todo el día" o "Del 22 de diciembre al 5 de enero". */
export function horarioEvento(e: Pick<EventoOpcion, "inicio" | "fin" | "todoElDia">): string {
  const rango = rangoCorto(e);
  if (rango) return rango.charAt(0).toUpperCase() + rango.slice(1);
  if (e.todoElDia) return "Todo el día";
  return e.fin ? `${horaDe(e.inicio)} – ${horaDe(e.fin)}` : horaDe(e.inicio);
}

/**
 * Lo que va en el aviso, con el artículo incluido para que la frase cierre en
 * los dos casos: "el miércoles 16 de diciembre, 09:30" o "del 22 de diciembre
 * al 5 de enero".
 */
export function cuandoEvento(e: Pick<EventoOpcion, "inicio" | "fin" | "todoElDia">): string {
  const rango = rangoCorto(e);
  if (rango) return rango;
  const dia = nombreDia(claveDia(e.inicio));
  return e.todoElDia ? `el ${dia} (todo el día)` : `el ${dia}, ${horaDe(e.inicio)}`;
}

/**
 * Agrupa por día (clave "AAAA-MM-DD") y ordena cada día: primero los de todo el
 * día, que no tienen hora, y después por hora de inicio. Un evento de varios
 * días aparece en cada uno.
 */
export function agruparPorDia(eventos: EventoOpcion[]): Map<string, EventoOpcion[]> {
  const ordenados = [...eventos].sort((a, b) => {
    if (a.todoElDia !== b.todoElDia) return a.todoElDia ? -1 : 1;
    return a.inicio.localeCompare(b.inicio);
  });
  const porDia = new Map<string, EventoOpcion[]>();
  for (const e of ordenados) {
    for (const dia of diasDelEvento(e)) {
      const lista = porDia.get(dia);
      if (lista) lista.push(e);
      else porDia.set(dia, [e]);
    }
  }
  return new Map([...porDia.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * Filtro de Prisma para los eventos que tocan algún día entre `desde` y
 * `hasta`: los que empiezan adentro y, además, los de varios días que
 * empezaron antes y siguen (unas vacaciones que arrancaron el mes pasado).
 */
export function filtroEnDias(desde: string, hasta: string): Prisma.EventoWhereInput {
  const rango = rangoDeDias(desde, hasta);
  return {
    OR: [
      { inicio: rango },
      { todoElDia: true, inicio: { lt: rango.gte }, fin: { gte: rango.gte } },
    ],
  };
}
