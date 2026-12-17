import type { Prisma } from "@/generated/prisma/client";

/**
 * Minutas de obra: la "agenda" de cada obra, un punteado con fecha. Acá viven
 * los tipos que viajan al cliente, el `include` de Prisma y las funciones
 * puras que comparten la burbuja del micrófono, la página /minutas y la
 * sección de cada obra.
 */

export const CATEGORIAS_MINUTA = [
  {
    clave: "OBRA",
    label: "Obra",
    // Lo común no lleva etiqueta en la línea de tiempo: solo se marcan las
    // decisiones, que son lo que no hay que olvidar.
    clase: "border-border bg-muted text-muted-foreground",
  },
  {
    clave: "DECISION_OBRA",
    label: "Decisión de obra",
    clase: "border-warning/40 bg-warning/10 text-warning",
  },
  {
    clave: "DECISION_PROYECTO",
    label: "Decisión de proyecto",
    clase: "border-foreground/30 bg-foreground/10 text-foreground",
  },
] as const;

export type CategoriaMinuta = (typeof CATEGORIAS_MINUTA)[number]["clave"];

export const CLAVES_CATEGORIA = CATEGORIAS_MINUTA.map((c) => c.clave) as [
  CategoriaMinuta,
  ...CategoriaMinuta[],
];

export function infoCategoria(categoria: CategoriaMinuta) {
  return CATEGORIAS_MINUTA.find((c) => c.clave === categoria) ?? CATEGORIAS_MINUTA[0];
}

export function esDecision(categoria: CategoriaMinuta) {
  return categoria !== "OBRA";
}

export const minutaInclude = {
  proyecto: { select: { id: true, nombre: true } },
  autor: { select: { id: true, nombre: true } },
  puntos: { orderBy: { orden: "asc" } },
} satisfies Prisma.MinutaInclude;

type MinutaConInclude = Prisma.MinutaGetPayload<{ include: typeof minutaInclude }>;

export type MinutaOpcion = {
  id: string;
  /** Null cuando la IA no reconoció la obra en el audio. */
  proyectoId: string | null;
  proyectoNombre: string | null;
  /** "AAAA-MM-DD": el día, sin hora ni huso. */
  fecha: string;
  categoria: CategoriaMinuta;
  textoOriginal: string | null;
  audioUrl: string | null;
  autorId: string | null;
  autorNombre: string | null;
  creadaEl: string;
  puntos: { id: string; texto: string }[];
};

export function mapMinuta(m: MinutaConInclude): MinutaOpcion {
  return {
    id: m.id,
    proyectoId: m.proyectoId,
    proyectoNombre: m.proyecto?.nombre ?? null,
    fecha: m.fecha.toISOString().slice(0, 10),
    categoria: m.categoria,
    textoOriginal: m.textoOriginal,
    audioUrl: m.audioUrl,
    autorId: m.autorId,
    autorNombre: m.autor?.nombre ?? null,
    creadaEl: m.createdAt.toISOString(),
    puntos: m.puntos.map((p) => ({ id: p.id, texto: p.texto })),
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

/**
 * Una nota escrita a mano → renglones del punteo: uno por línea, sin las
 * viñetas o números que la persona haya tipeado al principio.
 */
export function renglonesDeNota(texto: string) {
  return texto
    .split(/\n+/)
    .map((l) => l.replace(/^\s*([-•*]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
}
