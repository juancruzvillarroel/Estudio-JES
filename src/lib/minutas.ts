import type { Prisma } from "@/generated/prisma/client";

/**
 * Minutas de obra: lo que el equipo cuenta al salir de una visita, ordenado en
 * puntos con fecha. Acá viven los tipos que viajan al cliente, el `include`
 * de Prisma y las funciones puras que comparten la página global (/minutas),
 * la sección del proyecto y el asistente de carga.
 */

export const TIPOS_PUNTO = [
  {
    clave: "AVANCE",
    label: "Avance",
    plural: "Avances",
    // Colores con la misma paleta de tonos que el resto del sistema (ver
    // TONO_TEXTO en proyecto-secciones.tsx), para que verde siga queriendo
    // decir "hecho" y naranja "pide atención" en todas las pantallas.
    clase: "border-success/40 bg-success/10 text-success",
  },
  {
    clave: "DECISION",
    label: "Decisión",
    plural: "Decisiones",
    clase: "border-foreground/30 bg-foreground/10 text-foreground",
  },
  {
    clave: "PENDIENTE",
    label: "Pendiente",
    plural: "Pendientes",
    clase: "border-warning/40 bg-warning/10 text-warning",
  },
  {
    clave: "NOTA",
    label: "Nota",
    plural: "Notas",
    clase: "border-border bg-muted text-muted-foreground",
  },
] as const;

export type TipoPunto = (typeof TIPOS_PUNTO)[number]["clave"];

export const CLAVES_TIPO_PUNTO = TIPOS_PUNTO.map((t) => t.clave) as [TipoPunto, ...TipoPunto[]];

export function infoTipoPunto(tipo: TipoPunto) {
  return TIPOS_PUNTO.find((t) => t.clave === tipo) ?? TIPOS_PUNTO[3];
}

export const minutaInclude = {
  proyecto: { select: { id: true, nombre: true } },
  autor: { select: { id: true, nombre: true } },
  puntos: { orderBy: { orden: "asc" } },
} satisfies Prisma.MinutaInclude;

type MinutaConInclude = Prisma.MinutaGetPayload<{ include: typeof minutaInclude }>;

export type PuntoMinutaOpcion = { id: string; tipo: TipoPunto; texto: string };

export type MinutaOpcion = {
  id: string;
  proyectoId: string;
  proyectoNombre: string;
  /** "AAAA-MM-DD": el día de la visita, sin hora ni huso. */
  fecha: string;
  titulo: string;
  textoOriginal: string | null;
  audioUrl: string | null;
  autorId: string | null;
  autorNombre: string | null;
  creadaEl: string;
  puntos: PuntoMinutaOpcion[];
};

export function mapMinuta(m: MinutaConInclude): MinutaOpcion {
  return {
    id: m.id,
    proyectoId: m.proyectoId,
    proyectoNombre: m.proyecto.nombre,
    fecha: m.fecha.toISOString().slice(0, 10),
    titulo: m.titulo,
    textoOriginal: m.textoOriginal,
    audioUrl: m.audioUrl,
    autorId: m.autorId,
    autorNombre: m.autor?.nombre ?? null,
    creadaEl: m.createdAt.toISOString(),
    puntos: m.puntos.map((p) => ({ id: p.id, tipo: p.tipo, texto: p.texto })),
  };
}

/**
 * "AAAA-MM-DD" → Date al mediodía UTC, la convención del sistema para fechas
 * de calendario (ver src/lib/facturas.ts): así ningún huso horario la corre
 * al día anterior o al siguiente.
 */
export function fechaMinutaADate(dia: string) {
  return new Date(`${dia}T12:00:00.000Z`);
}

const FORMATO_DIA = new Intl.DateTimeFormat("es-AR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** "AAAA-MM-DD" → "miércoles 17 de diciembre de 2026". */
export function formatDiaMinuta(dia: string) {
  return FORMATO_DIA.format(fechaMinutaADate(dia));
}

// Palabras que delatan el tipo de una oración, para el modo sin IA. Se mira en
// este orden: "hay que decidir…" es un pendiente antes que una decisión.
//
// Los bordes de palabra se arman con `\p{L}` y no con `\b`: en JavaScript `\b`
// no considera letras a las acentuadas, y "se terminó" nunca coincidiría.
function pistas(expresiones: string[]) {
  return new RegExp(`(?<!\\p{L})(${expresiones.join("|")})(?!\\p{L})`, "iu");
}

const PISTAS_TIPO: { tipo: TipoPunto; patron: RegExp }[] = [
  {
    tipo: "PENDIENTE",
    patron: pistas([
      "falta", "faltan", "hay que", "tenemos que", "tienen que", "tengo que", "pedir", "pedirle",
      "revisar", "llamar", "mandar", "enviar", "averiguar", "coordinar", "pendiente", "queda por",
      "para el (lunes|martes|mi[ée]rcoles|jueves|viernes)", "antes del?",
    ]),
  },
  {
    tipo: "DECISION",
    patron: pistas([
      "se decidi[óo]", "decidimos", "se resolvi[óo]", "resolvimos", "se acord[óo]", "acordamos",
      "quedamos en", "se define", "se defini[óo]", "se cambia", "se reemplaza", "se aprueba",
      "se aprob[óo]", "en vez de", "en lugar de",
    ]),
  },
  {
    tipo: "AVANCE",
    patron: pistas([
      "se termin[óo]", "se termina", "terminaron", "se hizo", "se hicieron", "se coloc[óo]",
      "colocaron", "se hormigon[óo]", "hormigonaron", "ya est[áa]n?", "avanz[óo]", "avanzaron",
      "se complet[óo]", "qued[óo] (lista|listo|terminad[oa])", "se empez[óo]", "arrancaron",
      "se mont[óo]", "se instal[óo]",
    ]),
  },
];

/**
 * Ordena un texto en puntos sin usar IA: una oración por punto y el tipo
 * adivinado por palabras clave. Es el respaldo gratuito del asistente cuando
 * no hay IA configurada o no responde; como la persona revisa todo antes de
 * guardar, alcanza con que acierte la mayoría de las veces.
 */
export function ordenarSinIA(texto: string): {
  titulo: string;
  puntos: { tipo: TipoPunto; texto: string }[];
} {
  const oraciones = texto
    .split(/\n+|(?<=[.!?;])\s+/)
    .map((o) => o.replace(/^[-•*\d.)\s]+/, "").trim())
    .filter((o) => o.length > 2);

  const puntos = oraciones.map((o) => ({
    tipo: PISTAS_TIPO.find((p) => p.patron.test(o))?.tipo ?? ("NOTA" as TipoPunto),
    texto: o.charAt(0).toUpperCase() + o.slice(1),
  }));

  // Sin IA no hay quien resuma: el título es el principio de la primera
  // oración, para que la persona lo retoque si quiere.
  const primera = (oraciones[0] ?? "").replace(/[.!?;]+$/, "");
  const palabras = primera.split(/\s+/);
  const titulo = palabras.length > 8 ? `${palabras.slice(0, 8).join(" ")}…` : primera;

  return { titulo: titulo.charAt(0).toUpperCase() + titulo.slice(1), puntos };
}

/** Cuántos puntos de cada tipo tiene una minuta, para el renglón de resumen. */
export function contarPuntos(puntos: { tipo: TipoPunto }[]) {
  const cuenta = Object.fromEntries(TIPOS_PUNTO.map((t) => [t.clave, 0])) as Record<TipoPunto, number>;
  for (const p of puntos) cuenta[p.tipo] += 1;
  return cuenta;
}
