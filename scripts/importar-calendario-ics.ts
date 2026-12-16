/**
 * Importa al Calendario los eventos de un archivo .ics exportado de Outlook.
 *
 *   node --env-file=.env --env-file=.env.local --import tsx scripts/importar-calendario-ics.ts <archivo.ics>
 *       Solo muestra qué se cargaría (no toca la base).
 *   ... <archivo.ics> --aplicar
 *       Los carga. Toca la base real: correrlo solo cuando se revisó la lista.
 *
 * El tipo, la obra y la persona de las vacaciones se deducen del título con
 * las reglas de abajo, que salen de cómo el estudio escribía en Outlook
 * ("RICH - Hormigón S1", "Vacaciones pili"). Lo que no conviene pasar
 * (cumpleaños, cosas personales, eventos que se repiten) va en EXCLUIR.
 *
 * No genera avisos en la campanita: son eventos que ya estaban agendados, y
 * avisar de cuarenta a la vez solo taparía los avisos de verdad. Tampoco
 * duplica: si ya hay un evento con el mismo título y el mismo inicio, se lo
 * saltea, así que correrlo dos veces no carga todo dos veces.
 */
import { readFileSync } from "node:fs";
import { prisma } from "../src/lib/db";
import { aInstante, sumarDias, type TipoEvento } from "../src/lib/calendario";

const archivo = process.argv[2];
const aplicar = process.argv.includes("--aplicar");
if (!archivo) {
  console.error("Falta el archivo .ics");
  process.exit(1);
}

/** Quien queda como autor de lo importado. */
const AUTOR_USUARIO = "juan.cruz.villarroel";

/** Títulos que no se pasan (en minúscula, se busca que el título los contenga). */
const EXCLUIR = ["regar a luz", "cumple"];

/** Palabras del título → obra. Se prueban en orden; gana la primera. */
const OBRAS: [RegExp, string][] = [
  // "RICH" es como se abreviaba Argerich en Outlook.
  [/\bargerich\b|\brich\b/i, "ARGERICH"],
  // RJ, AVO, RCO y "marta 8°" eran todos de Bolivia (confirmado por Juan).
  [/\bbolivia\b|3098|\brj\b|\bavo\b|\brco\b|\bmarta\b/i, "BOLIVIA"],
  [/\bcondarco\b|\bcdc\b/i, "CONDARCO"],
  [/\bhabana\b|\bhab\b|3329/i, "HABANA"],
  [/\blibertador\b|\blib\b/i, "LIBERTADOR"],
  [/\bsolano\s*lopez\b/i, "SOLANO LOPEZ"],
  [/\bcharlone\b/i, "CHARLONE"],
  [/\bvilela\b/i, "VILELA"],
  [/\bmario\s*bravo\b/i, "MARIO BRAVO"],
  [/\bblanco\s*encalada\b/i, "BLANCO ENCALADA"],
];

/** Nombre en "Vacaciones X" → usuario. */
const PERSONAS: [RegExp, string][] = [
  [/\baldi\b|\baldana\b/i, "aldana.petracca"],
  [/\bmanu\b|\bmanuel\b/i, "manuel.lozano"],
  [/\bpili\b|\bpilar\b/i, "pilar.fernandez.fevola"],
  [/\bjorge\b/i, "jorge.garcia"],
  [/\bjuanse\b/i, "juanse.abeledo"],
  [/\bjuan\b/i, "juan.cruz.villarroel"],
  [/\bmale\b|\bmalena\b/i, "malena.costa"],
];

function tipoDe(titulo: string): TipoEvento {
  const t = titulo.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (/vacaciones/.test(t)) return "VACACIONES";
  if (/hormigon|llenado/.test(t)) return "HORMIGONADO";
  if (/entrega/.test(t)) return "ENTREGA_MATERIALES";
  if (/verificacion|revision|medicion|recorrida|inspeccion/.test(t)) return "INSPECCION";
  if (/reunion|srdm|firma/.test(t)) return "REUNION";
  return "OTRO";
}

type Crudo = Record<string, { valor: string; params: string }>;

/** Lee los VEVENT del archivo. Las líneas largas vienen cortadas y siguen con un espacio. */
function leerEventos(texto: string): Crudo[] {
  const lineas = texto.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const eventos: Crudo[] = [];
  let actual: Crudo | null = null;
  for (const linea of lineas) {
    if (linea === "BEGIN:VEVENT") actual = {};
    else if (linea === "END:VEVENT") {
      if (actual) eventos.push(actual);
      actual = null;
    } else if (actual) {
      const dosPuntos = linea.indexOf(":");
      if (dosPuntos === -1) continue;
      const [clave, ...params] = linea.slice(0, dosPuntos).split(";");
      actual[clave] = { valor: linea.slice(dosPuntos + 1), params: params.join(";") };
    }
  }
  return eventos;
}

const desescapar = (s: string) =>
  s.replace(/\\n/g, " ").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\s+/g, " ").trim();

/** "20261207T083000" (hora de Buenos Aires, que es la zona del archivo) → día y hora. */
function partir(valor: string) {
  const dia = `${valor.slice(0, 4)}-${valor.slice(4, 6)}-${valor.slice(6, 8)}`;
  const hora = valor.length >= 13 ? `${valor.slice(9, 11)}:${valor.slice(11, 13)}` : null;
  return { dia, hora };
}

(async () => {
  const [proyectos, usuarios] = await Promise.all([
    prisma.proyecto.findMany({ select: { id: true, nombre: true } }),
    prisma.user.findMany({ select: { id: true, usuario: true, nombre: true } }),
  ]);
  const proyectoPorNombre = new Map(proyectos.map((p) => [p.nombre, p.id]));
  const usuarioPor = new Map(usuarios.map((u) => [u.usuario, u]));
  const autor = usuarioPor.get(AUTOR_USUARIO);
  if (!autor) throw new Error(`No existe el usuario ${AUTOR_USUARIO}`);

  const crudos = leerEventos(readFileSync(archivo, "utf8"));
  const filas: string[] = [];
  let cargados = 0;
  let salteados = 0;

  for (const c of crudos) {
    const titulo = desescapar(c.SUMMARY?.valor ?? "(sin título)");
    const nota = desescapar(c.DESCRIPTION?.valor ?? "");

    const motivoExclusion = c.RRULE
      ? "se repite (no se importa)"
      : EXCLUIR.find((e) => titulo.toLowerCase().includes(e))
        ? "personal"
        : null;

    const todoElDia = c.DTSTART.params.includes("VALUE=DATE");
    const inicio = partir(c.DTSTART.valor);
    const finCrudo = c.DTEND ? partir(c.DTEND.valor) : null;

    // En el .ics el fin de un evento de todo el día es el día siguiente al
    // último (exclusivo); en el calendario es el último día mismo.
    const ultimoDia = todoElDia && finCrudo ? sumarDias(finCrudo.dia, -1) : inicio.dia;
    const tipo = tipoDe(titulo);
    const obra = OBRAS.find(([re]) => re.test(`${titulo} ${nota}`))?.[1] ?? null;
    const persona =
      tipo === "VACACIONES" ? (PERSONAS.find(([re]) => re.test(titulo))?.[1] ?? null) : null;

    const datos = {
      titulo,
      tipo,
      todoElDia,
      inicio: aInstante(inicio.dia, todoElDia ? null : inicio.hora),
      fin: todoElDia
        ? ultimoDia > inicio.dia
          ? aInstante(ultimoDia)
          : null
        : finCrudo?.hora && finCrudo.hora !== inicio.hora
          ? aInstante(inicio.dia, finCrudo.hora)
          : null,
      proyectoId: obra ? (proyectoPorNombre.get(obra) ?? null) : null,
    };

    const cuando = todoElDia
      ? ultimoDia > inicio.dia
        ? `${inicio.dia} al ${ultimoDia}`
        : `${inicio.dia} todo el día`
      : `${inicio.dia} ${inicio.hora}${datos.fin ? `-${finCrudo!.hora}` : ""}`;
    const quien = persona ? usuarioPor.get(persona)?.nombre : "";
    filas.push(
      [
        motivoExclusion ? "NO " : "SI ",
        cuando.padEnd(24),
        titulo.padEnd(40),
        (motivoExclusion ?? tipo).padEnd(20),
        (obra ?? "").padEnd(12),
        quien ?? "",
      ].join(" | ")
    );

    if (!aplicar || motivoExclusion) continue;

    const existe = await prisma.evento.findFirst({
      where: { titulo: datos.titulo, inicio: datos.inicio },
      select: { id: true },
    });
    if (existe) {
      salteados++;
      continue;
    }
    await prisma.evento.create({
      data: {
        ...datos,
        creadoPorId: autor.id,
        participantes: persona
          ? { create: [{ userId: usuarioPor.get(persona)!.id }] }
          : undefined,
      },
    });
    cargados++;
  }

  console.log(filas.join("\n"));
  console.log(
    aplicar
      ? `\nCargados: ${cargados}. Ya estaban: ${salteados}.`
      : `\n${crudos.length} eventos en el archivo. Nada se cargó (falta --aplicar).`
  );
  process.exit(0);
})();
