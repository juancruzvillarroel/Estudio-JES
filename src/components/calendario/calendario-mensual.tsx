"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  TIPOS_EVENTO,
  TIPO_EVENTO_POR_VALOR,
  agruparPorDia,
  claveMes,
  diasDeLaGrilla,
  diasDelEvento,
  horaDe,
  horarioEvento,
  lunesDe,
  nombreDia,
  soloNombreMes,
  sumarDias,
  sumarMeses,
  type EventoOpcion,
  type VistaCalendario,
} from "@/lib/calendario";
import { EventoDialog } from "./evento-dialog";

type Opcion = { id: string; nombre: string };

const DIAS_SEMANA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

const VISTAS: { value: VistaCalendario; label: string }[] = [
  { value: "mes", label: "Mes" },
  { value: "semana", label: "Semana" },
  { value: "laboral", label: "Semana laboral" },
];

/** Cuántos eventos entran en una celda del mes antes de resumir el resto en "+N más". */
const MAX_POR_CELDA = 3;

const TODAS_LAS_OBRAS = "";

/** La URL de una vista para un período: el mes en la vista mensual, el lunes en las de semana. */
function urlVista(vista: VistaCalendario, periodo: string) {
  return vista === "mes" ? `/calendario?mes=${periodo}` : `/calendario?vista=${vista}&semana=${periodo}`;
}

const DIA_Y_MES = new Intl.DateTimeFormat("es-AR", { timeZone: "UTC", day: "numeric", month: "long" });
const diaYMes = (dia: string) => DIA_Y_MES.format(new Date(`${dia}T12:00:00Z`));

export function CalendarioMensual({
  vista,
  mes,
  lunes,
  hoy,
  eventos,
  proyectos,
  usuarios,
}: {
  vista: VistaCalendario;
  /** "AAAA-MM" del mes que se muestra (en las vistas de semana, el del lunes). */
  mes: string;
  /** "AAAA-MM-DD" del lunes de la semana que se muestra (vistas de semana). */
  lunes: string;
  /** "AAAA-MM-DD" de hoy en Buenos Aires, calculado en el servidor. */
  hoy: string;
  eventos: EventoOpcion[];
  proyectos: Opcion[];
  usuarios: Opcion[];
}) {
  const [dialogo, setDialogo] = useState<{
    abierto: boolean;
    evento: EventoOpcion | null;
    dia: string;
  }>({ abierto: false, evento: null, dia: hoy });
  const [obra, setObra] = useState(TODAS_LAS_OBRAS);

  const abrirNuevo = (dia: string) => setDialogo({ abierto: true, evento: null, dia });
  const abrirEvento = (evento: EventoOpcion) =>
    setDialogo({ abierto: true, evento, dia: hoy });

  // Lo que se dibuja: en el mes, semanas completas de lunes a domingo; en la
  // semana, una sola; en la laboral, esa misma semana cortada en el viernes.
  const columnas = vista === "laboral" ? 5 : 7;
  const semanas =
    vista === "mes"
      ? (() => {
          const dias = diasDeLaGrilla(mes);
          return Array.from({ length: dias.length / 7 }, (_, i) => dias.slice(i * 7, i * 7 + 7));
        })()
      : [Array.from({ length: columnas }, (_, i) => sumarDias(lunes, i))];
  const diasVisibles = semanas.flat();
  const enPeriodo = (dia: string) =>
    vista === "mes" ? claveMes(dia) === mes : diasVisibles.includes(dia);

  // El filtro por obra es de la vista nomás: los eventos del período ya están
  // todos acá y son pocos, no hace falta volver a pedirlos al servidor.
  const visibles = obra ? eventos.filter((e) => e.proyectoId === obra) : eventos;
  const porDia = agruparPorDia(visibles);

  // Para la agenda de abajo, los días del período que tienen algo. Un evento de
  // varios días va una sola vez, en su primer día dentro del período: repetido
  // en cada uno llenaría la agenda de vacaciones. El renglón ya dice el rango.
  const agenda = new Map<string, EventoOpcion[]>();
  const yaEnAgenda = new Set<string>();
  for (const [dia, delDia] of porDia) {
    if (!enPeriodo(dia)) continue;
    const nuevos = delDia.filter((e) => !yaEnAgenda.has(e.id));
    nuevos.forEach((e) => yaEnAgenda.add(e.id));
    if (nuevos.length > 0) agenda.set(dia, nuevos);
  }
  const diasConEventos = [...agenda.keys()];

  // Flechas: de a un mes o de a una semana, según la vista.
  const anterior = vista === "mes" ? sumarMeses(mes, -1) : sumarDias(lunes, -7);
  const siguiente = vista === "mes" ? sumarMeses(mes, 1) : sumarDias(lunes, 7);
  const unidad = vista === "mes" ? "Mes" : "Semana";
  const hoyEnPantalla = vista === "mes" ? claveMes(hoy) === mes : lunesDe(hoy) === lunes;

  // Al cambiar de vista se queda en la misma fecha: del mes a la semana se va
  // a la de hoy si hoy cae en ese mes, y si no a la primera del mes.
  const periodoPara = (destino: VistaCalendario) => {
    if (destino === "mes") return vista === "mes" ? mes : claveMes(lunes);
    if (vista !== "mes") return lunes;
    return lunesDe(claveMes(hoy) === mes ? hoy : `${mes}-01`);
  };

  const ultimoVisible = diasVisibles[diasVisibles.length - 1];
  const nombreSemana =
    claveMes(lunes) === claveMes(ultimoVisible)
      ? `Semana del ${Number(lunes.slice(8))} al ${diaYMes(ultimoVisible)}`
      : `Semana del ${diaYMes(lunes)} al ${diaYMes(ultimoVisible)}`;

  const obraItems = Object.fromEntries([
    [TODAS_LAS_OBRAS, "Todas las obras"],
    ...proyectos.map((p) => [p.id, p.nombre]),
  ]);

  return (
    <div className="flex flex-col gap-4">
      {/* Arriba de todo, qué se quiere ver. Abajo, el período: el año y el
          mes juntos y del mismo tamaño, que al tocarlos dejan saltar a
          cualquier mes sin pasar por las flechas. */}
      <SelectorVista vista={vista} hrefDe={(v) => urlVista(v, periodoPara(v))} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={urlVista(vista, anterior)}
            aria-label={`${unidad} anterior`}
            title={`${unidad} anterior`}
            className={buttonVariants({ variant: "outline", size: "icon" })}
          >
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <SelectorMes mes={mes} vista={vista} />
          <Link
            href={urlVista(vista, siguiente)}
            aria-label={`${unidad} siguiente`}
            title={`${unidad} siguiente`}
            className={buttonVariants({ variant: "outline", size: "icon" })}
          >
            <ChevronRight className="h-5 w-5" />
          </Link>
          {vista !== "mes" && (
            <span className="ml-1 text-lg text-muted-foreground">{nombreSemana}</span>
          )}
          {!hoyEnPantalla && (
            <Link
              href={vista === "mes" ? "/calendario" : `/calendario?vista=${vista}`}
              className={buttonVariants({ variant: "ghost", size: "sm", className: "ml-1" })}
            >
              Volver a hoy
            </Link>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={obra} onValueChange={(v) => setObra(v ?? TODAS_LAS_OBRAS)} items={obraItems}>
            <SelectTrigger className="w-48">
              <SelectValue placeholder="Todas las obras" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODAS_LAS_OBRAS}>Todas las obras</SelectItem>
              {proyectos.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={() => abrirNuevo(enPeriodo(hoy) ? hoy : diasVisibles.find(enPeriodo)!)}>
            <Plus className="h-4 w-4" />
            Nuevo evento
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {TIPOS_EVENTO.map((t) => (
          <span key={t.value} className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className={cn("h-2 w-2 rounded-full", t.punto)} />
            {t.label}
          </span>
        ))}
      </div>

      {/* La grilla es para pantallas anchas; en el celular las columnas no
          dejan leer nada, y ahí manda la agenda de abajo. */}
      <div className="hidden overflow-hidden rounded-lg border border-neutral-300 md:block dark:border-neutral-700">
        {/* Fondo oscuro, el mismo de los encabezados de tarjeta del Inicio,
            para que la fila de los días se despegue de la grilla. */}
        <div
          className="grid bg-neutral-800"
          style={{ gridTemplateColumns: `repeat(${columnas}, minmax(0, 1fr))` }}
        >
          {DIAS_SEMANA.slice(0, columnas).map((d) => (
            <div
              key={d}
              className="px-3 py-2.5 text-sm font-semibold tracking-wide text-white uppercase"
            >
              {d}
            </div>
          ))}
        </div>
        {semanas.map((semana, filaSemana) => (
          <SemanaGrilla
            key={semana[0]}
            semana={semana}
            vista={vista}
            mes={mes}
            hoy={hoy}
            eventos={visibles}
            porDia={porDia}
            ultimaFila={filaSemana === semanas.length - 1}
            onNuevo={abrirNuevo}
            onEvento={abrirEvento}
          />
        ))}
      </div>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">
          {vista === "mes" ? "Agenda del mes" : "Agenda de la semana"}
        </h3>
        {diasConEventos.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No hay eventos agendados {vista === "mes" ? "este mes" : "esta semana"}
            {obra ? " para esta obra" : ""}.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {diasConEventos.map((dia) => (
              <div key={dia} className="flex flex-col gap-1.5">
                <p
                  className={cn(
                    "text-xs font-medium capitalize text-muted-foreground",
                    dia === hoy && "text-foreground"
                  )}
                >
                  {nombreDia(dia)}
                  {dia === hoy && " · hoy"}
                </p>
                {agenda.get(dia)!.map((e) => (
                  <FilaEvento key={e.id} evento={e} onClick={() => abrirEvento(e)} />
                ))}
              </div>
            ))}
          </div>
        )}
      </section>

      <EventoDialog
        open={dialogo.abierto}
        onOpenChange={(abierto) => setDialogo((prev) => ({ ...prev, abierto }))}
        evento={dialogo.evento}
        diaInicial={dialogo.dia}
        proyectos={proyectos}
        usuarios={usuarios}
      />
    </div>
  );
}

/**
 * Una fila de la grilla: siete días (cinco en la semana laboral) con cuatro
 * capas apiladas en la misma grilla de CSS:
 *
 * 1. El fondo de cada día (gris si es de otro mes).
 * 2. Los números y el + para agendar, arriba.
 * 3. Las tiras de los eventos de varios días, un renglón por carril, y debajo
 *    los eventos de un solo día de cada celda.
 * 4. Los bordes de cada día, encima de todo y sin capturar clics. Van al
 *    final para que las tiras no los tapen: así cada día queda como un
 *    cuadrado cerrado y la tira se sigue leyendo entera por el color.
 */
function SemanaGrilla({
  semana,
  vista,
  mes,
  hoy,
  eventos,
  porDia,
  ultimaFila,
  onNuevo,
  onEvento,
}: {
  semana: string[];
  vista: VistaCalendario;
  mes: string;
  hoy: string;
  eventos: EventoOpcion[];
  porDia: Map<string, EventoOpcion[]>;
  ultimaFila: boolean;
  onNuevo: (dia: string) => void;
  onEvento: (evento: EventoOpcion) => void;
}) {
  const esMes = vista === "mes";
  const tiras = tirasDeLaSemana(semana, eventos);
  const carriles = tiras.reduce((max, t) => Math.max(max, t.carril + 1), 0);
  const tituloDe = (e: EventoOpcion) =>
    `${horarioEvento(e)} · ${e.titulo}${e.proyectoNombre ? ` · ${e.proyectoNombre}` : ""}`;

  // Las filas se escriben una por una y no con repeat(): en una semana sin
  // tiras quedaría repeat(0, auto), que el navegador toma como inválido y
  // descarta la regla entera. Sin filas definidas, el fondo y el borde de
  // cada día ("1 / -1") cubrían solo el número y los eventos quedaban afuera
  // del cuadrado.
  const filas = ["auto", ...Array<string>(carriles).fill("auto"), "1fr"].join(" ");

  return (
    <div
      className="grid"
      style={{
        gridTemplateColumns: `repeat(${semana.length}, minmax(0, 1fr))`,
        gridTemplateRows: filas,
      }}
    >
      {semana.map((dia, i) => (
        <div
          key={`fondo-${dia}`}
          style={{ gridColumn: i + 1, gridRow: "1 / -1" }}
          className={cn(
            esMes ? "min-h-32" : "min-h-[28rem]",
            esMes && claveMes(dia) !== mes && "bg-muted/40",
            dia === hoy && "bg-primary/5"
          )}
        />
      ))}

      {semana.map((dia, i) => {
        const delMes = !esMes || claveMes(dia) === mes;
        const esHoy = dia === hoy;
        return (
          <div
            key={`numero-${dia}`}
            style={{ gridColumn: i + 1, gridRow: 1 }}
            className="flex items-center justify-between p-1.5"
          >
            <span
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-full text-lg font-semibold tabular-nums",
                esHoy && "bg-primary text-primary-foreground",
                !esHoy && !delMes && "font-normal text-muted-foreground/60"
              )}
            >
              {Number(dia.slice(8))}
            </span>
            <button
              type="button"
              onClick={() => onNuevo(dia)}
              aria-label={`Agendar el ${nombreDia(dia)}`}
              title="Agendar en este día"
              className="relative z-20 rounded p-0.5 text-muted-foreground/40 transition-colors hover:bg-muted hover:text-foreground"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        );
      })}

      {tiras.map((t) => (
        <button
          key={`${t.evento.id}-${semana[0]}`}
          type="button"
          onClick={() => onEvento(t.evento)}
          title={tituloDe(t.evento)}
          style={{ gridColumn: `${t.columna + 1} / span ${t.largo}`, gridRow: t.carril + 2 }}
          className={cn(
            "my-0.5 truncate px-2 py-1 text-left text-xs font-medium",
            TIPO_EVENTO_POR_VALOR[t.evento.tipo].pastilla,
            // Puntas redondeadas solo donde el evento empieza o termina de
            // verdad: si sigue antes o después de lo que se ve, la tira llega
            // al borde, recta, con una flechita.
            t.siguePrevia ? "ml-0 rounded-l-none" : "ml-1 rounded-l",
            t.sigueDespues ? "mr-0 rounded-r-none" : "mr-1 rounded-r"
          )}
        >
          {t.siguePrevia && <span className="mr-1 opacity-60">←</span>}
          {t.evento.titulo}
          {t.sigueDespues && <span className="ml-1 opacity-60">→</span>}
        </button>
      ))}

      {semana.map((dia, i) => {
        const deUnDia = (porDia.get(dia) ?? []).filter((e) => !esDeVariosDias(e));
        // En la semana hay lugar: se ve todo, con la hora y la obra en
        // renglones aparte. En el mes, los primeros y un "+N más".
        const mostrados = esMes ? deUnDia.slice(0, MAX_POR_CELDA) : deUnDia;
        return (
          <div
            key={`eventos-${dia}`}
            style={{ gridColumn: i + 1, gridRow: carriles + 2 }}
            className="flex min-w-0 flex-col gap-1 px-1.5 pt-0.5 pb-1.5"
          >
            {mostrados.map((e) =>
              esMes ? (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => onEvento(e)}
                  title={tituloDe(e)}
                  className={cn(
                    "truncate rounded px-1.5 py-0.5 text-left text-xs",
                    TIPO_EVENTO_POR_VALOR[e.tipo].pastilla
                  )}
                >
                  {!e.todoElDia && (
                    <span className="mr-1 tabular-nums opacity-70">{horaDe(e.inicio)}</span>
                  )}
                  {e.titulo}
                </button>
              ) : (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => onEvento(e)}
                  title={tituloDe(e)}
                  className={cn(
                    "flex flex-col rounded px-2 py-1.5 text-left text-xs",
                    TIPO_EVENTO_POR_VALOR[e.tipo].pastilla
                  )}
                >
                  <span className="tabular-nums opacity-70">{horarioEvento(e)}</span>
                  <span className="font-medium">{e.titulo}</span>
                  {e.proyectoNombre && <span className="opacity-70">{e.proyectoNombre}</span>}
                </button>
              )
            )}
            {mostrados.length < deUnDia.length && (
              <span className="px-1.5 text-xs text-muted-foreground">
                +{deUnDia.length - mostrados.length} más (ver abajo)
              </span>
            )}
          </div>
        );
      })}

      {semana.map((dia, i) => (
        <div
          key={`borde-${dia}`}
          aria-hidden
          style={{ gridColumn: i + 1, gridRow: "1 / -1" }}
          className={cn(
            "pointer-events-none z-10 border-neutral-300 dark:border-neutral-700",
            i !== semana.length - 1 && "border-r",
            !ultimaFila && "border-b"
          )}
        />
      ))}
    </div>
  );
}

const esDeVariosDias = (e: EventoOpcion) => diasDelEvento(e).length > 1;

/** El pedazo de un evento de varios días que cae en una fila de la grilla. */
type Tira = {
  evento: EventoOpcion;
  /** 0 = el primer día de la fila (lunes). */
  columna: number;
  /** Cuántos días de la fila ocupa. */
  largo: number;
  /** Renglón dentro de la franja de tiras, para que dos no se pisen. */
  carril: number;
  siguePrevia: boolean;
  sigueDespues: boolean;
};

/**
 * Corta los eventos de varios días en una tira por fila y les reparte
 * renglones: cada tira va al primer renglón libre en todos sus días, así dos
 * vacaciones que se pisan quedan una arriba de la otra.
 *
 * Las más largas se acomodan primero: si una corta tomara el primer renglón,
 * la larga quedaría más abajo en toda la semana por un solo día.
 *
 * La fila puede tener cinco días (semana laboral): unas vacaciones que siguen
 * el sábado se cortan en el viernes y quedan marcadas como que siguen.
 */
function tirasDeLaSemana(semana: string[], eventos: EventoOpcion[]): Tira[] {
  const desde = semana[0];
  const hasta = semana[semana.length - 1];
  const pedazos = eventos
    .filter(esDeVariosDias)
    .map((evento) => {
      const dias = diasDelEvento(evento);
      const primero = dias[0];
      const ultimo = dias[dias.length - 1];
      if (ultimo < desde || primero > hasta) return null;
      const ini = primero < desde ? desde : primero;
      const fin = ultimo > hasta ? hasta : ultimo;
      return {
        evento,
        columna: semana.indexOf(ini),
        largo: semana.indexOf(fin) - semana.indexOf(ini) + 1,
        siguePrevia: primero < desde,
        sigueDespues: ultimo > hasta,
      };
    })
    .filter((p) => p !== null)
    .sort((a, b) => a.columna - b.columna || b.largo - a.largo);

  const ocupados: boolean[][] = [];
  return pedazos.map((p) => {
    let carril = 0;
    while (ocupados[carril]?.slice(p.columna, p.columna + p.largo).some(Boolean)) {
      carril++;
    }
    ocupados[carril] ??= Array(semana.length).fill(false);
    for (let c = p.columna; c < p.columna + p.largo; c++) ocupados[carril][c] = true;
    return { ...p, carril };
  });
}

/**
 * Mes / Semana / Semana laboral como un interruptor: una pastilla blanca que
 * se desliza hasta la opción elegida.
 *
 * La pastilla se mueve apenas se toca, sin esperar a que llegue la página
 * nueva: si esperara al servidor, el clic parecería no haber hecho nada
 * durante ese rato y el movimiento llegaría tarde. Cuando la navegación
 * termina, la vista que manda la URL vuelve a ser la verdad (y coincide).
 *
 * Las tres opciones tienen el mismo ancho para que la pastilla sea una sola
 * pieza que solo cambia de lugar, sin tener que medir cada texto.
 */
function SelectorVista({
  vista,
  hrefDe,
}: {
  vista: VistaCalendario;
  hrefDe: (vista: VistaCalendario) => string;
}) {
  const [elegida, setElegida] = useState(vista);
  const [vistaPrevia, setVistaPrevia] = useState(vista);
  if (vista !== vistaPrevia) {
    setVistaPrevia(vista);
    setElegida(vista);
  }
  const indice = VISTAS.findIndex((v) => v.value === elegida);

  return (
    <div
      role="tablist"
      aria-label="Vista del calendario"
      className="relative grid w-fit grid-cols-3 rounded-lg border bg-muted/60 p-0.5"
    >
      <span
        aria-hidden
        className="absolute inset-y-0.5 left-0.5 rounded-md bg-background shadow-sm transition-transform duration-300 ease-out motion-reduce:transition-none"
        style={{
          width: `calc((100% - 0.25rem) / ${VISTAS.length})`,
          transform: `translateX(${indice * 100}%)`,
        }}
      />
      {VISTAS.map((v) => (
        <Link
          key={v.value}
          role="tab"
          aria-selected={elegida === v.value}
          href={hrefDe(v.value)}
          onClick={() => setElegida(v.value)}
          className={cn(
            "relative z-10 rounded-md px-4 py-1.5 text-center text-sm whitespace-nowrap transition-colors duration-300",
            elegida === v.value
              ? "font-semibold text-foreground"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {v.label}
        </Link>
      ))}
    </div>
  );
}

const MESES = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));

/**
 * "2026 Diciembre", que al tocarlo abre un selector: arriba el año con sus
 * flechas, abajo los doce meses. Así ir a algo de hace dos años son tres
 * clics y no veinticuatro. En las vistas de semana lleva a la primera semana
 * del mes elegido, sin cambiar de vista.
 */
function SelectorMes({ mes, vista }: { mes: string; vista: VistaCalendario }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const anioActual = Number(mes.slice(0, 4));
  // El año que se está mirando adentro del selector, que puede no ser el del
  // mes en pantalla mientras se busca.
  const [anio, setAnio] = useState(anioActual);

  const ir = (destino: string) => {
    setAbierto(false);
    router.push(urlVista(vista, vista === "mes" ? destino : lunesDe(`${destino}-01`)));
  };

  return (
    <Popover
      open={abierto}
      onOpenChange={(abrir) => {
        setAbierto(abrir);
        if (abrir) setAnio(anioActual);
      }}
    >
      <PopoverTrigger
        title="Elegir mes y año"
        className="flex items-baseline gap-3 rounded-lg px-2 py-0.5 text-4xl font-bold tracking-tight transition-colors hover:bg-muted"
      >
        <span className="tabular-nums">{anioActual}</span>
        <span className="capitalize">{soloNombreMes(mes)}</span>
        <ChevronDown className="h-6 w-6 self-center text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent className="w-72">
        <div className="mb-3 flex items-center justify-between">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Año anterior"
            title="Año anterior"
            onClick={() => setAnio((a) => a - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-lg font-semibold tabular-nums">{anio}</span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Año siguiente"
            title="Año siguiente"
            onClick={() => setAnio((a) => a + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {MESES.map((m) => {
            const destino = `${anio}-${m}`;
            return (
              <button
                key={m}
                type="button"
                onClick={() => ir(destino)}
                className={cn(
                  "rounded-md px-2 py-2 text-sm capitalize transition-colors hover:bg-muted",
                  destino === mes && "bg-primary font-semibold text-primary-foreground hover:bg-primary/80"
                )}
              >
                {soloNombreMes(destino)}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Un evento en formato renglón, para la agenda y el Inicio. */
export function FilaEvento({
  evento,
  onClick,
}: {
  evento: EventoOpcion;
  onClick?: () => void;
}) {
  const contenido = (
    <>
      <span
        className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", TIPO_EVENTO_POR_VALOR[evento.tipo].punto)}
      />
      <span className="w-24 shrink-0 text-xs tabular-nums text-muted-foreground">
        {horarioEvento(evento)}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{evento.titulo}</span>
        <span className="truncate text-xs text-muted-foreground">
          {[
            TIPO_EVENTO_POR_VALOR[evento.tipo].label,
            evento.proyectoNombre,
            evento.participantes.length > 0
              ? evento.participantes.map((p) => p.nombre).join(", ")
              : "Todo el equipo",
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
    </>
  );

  const clases = "flex items-start gap-2 rounded-md border px-3 py-2 text-left";
  if (!onClick) return <div className={clases}>{contenido}</div>;
  return (
    <button type="button" onClick={onClick} className={cn(clases, "hover:bg-muted/50")}>
      {contenido}
    </button>
  );
}
