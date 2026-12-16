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
  nombreDia,
  nombreMes,
  soloNombreMes,
  sumarMeses,
  type EventoOpcion,
} from "@/lib/calendario";
import { EventoDialog } from "./evento-dialog";

type Opcion = { id: string; nombre: string };

const DIAS_SEMANA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

/** Cuántos eventos entran en una celda antes de resumir el resto en "+N más". */
const MAX_POR_CELDA = 3;

const TODAS_LAS_OBRAS = "";

export function CalendarioMensual({
  mes,
  hoy,
  eventos,
  proyectos,
  usuarios,
}: {
  /** "AAAA-MM" del mes que se muestra. */
  mes: string;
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

  // El filtro por obra es de la vista nomás: los eventos del mes ya están
  // todos acá y son pocos, no hace falta volver a pedirlos al servidor.
  const visibles = obra ? eventos.filter((e) => e.proyectoId === obra) : eventos;
  const porDia = agruparPorDia(visibles);
  const dias = diasDeLaGrilla(mes);
  const semanas = Array.from({ length: dias.length / 7 }, (_, i) => dias.slice(i * 7, i * 7 + 7));

  // Para la agenda de abajo, los días de este mes que tienen algo. Un evento de
  // varios días va una sola vez, en su primer día dentro del mes: repetido en
  // cada uno llenaría la agenda de vacaciones. El renglón ya dice el rango.
  const agenda = new Map<string, EventoOpcion[]>();
  const yaEnAgenda = new Set<string>();
  for (const [dia, delDia] of porDia) {
    if (claveMes(dia) !== mes) continue;
    const nuevos = delDia.filter((e) => !yaEnAgenda.has(e.id));
    nuevos.forEach((e) => yaEnAgenda.add(e.id));
    if (nuevos.length > 0) agenda.set(dia, nuevos);
  }
  const diasConEventos = [...agenda.keys()];

  const obraItems = Object.fromEntries([
    [TODAS_LAS_OBRAS, "Todas las obras"],
    ...proyectos.map((p) => [p.id, p.nombre]),
  ]);

  return (
    <div className="flex flex-col gap-4">
      {/* El año y el mes van juntos y del mismo tamaño, arriba de la fila de
          los días de la semana. Tocarlos abre el selector para saltar a
          cualquier mes de cualquier año sin pasar por las flechas. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/calendario?mes=${sumarMeses(mes, -1)}`}
            aria-label="Mes anterior"
            title="Mes anterior"
            className={buttonVariants({ variant: "outline", size: "icon" })}
          >
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <SelectorMes mes={mes} />
          <Link
            href={`/calendario?mes=${sumarMeses(mes, 1)}`}
            aria-label="Mes siguiente"
            title="Mes siguiente"
            className={buttonVariants({ variant: "outline", size: "icon" })}
          >
            <ChevronRight className="h-5 w-5" />
          </Link>
          {claveMes(hoy) !== mes && (
            <Link
              href="/calendario"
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
          <Button onClick={() => abrirNuevo(claveMes(hoy) === mes ? hoy : `${mes}-01`)}>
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

      {/* La grilla del mes es para pantallas anchas; en el celular siete
          columnas no dejan leer nada, y ahí manda la agenda de abajo. */}
      <div className="hidden overflow-hidden rounded-lg border md:block">
        {/* Fondo oscuro, el mismo de los encabezados de tarjeta del Inicio,
            para que la fila de los días se despegue de la grilla. */}
        <div className="grid grid-cols-7 bg-neutral-800">
          {DIAS_SEMANA.map((d) => (
            <div
              key={d}
              className="px-3 py-2.5 text-sm font-semibold tracking-wide text-white uppercase"
            >
              {d}
            </div>
          ))}
        </div>
        {semanas.map((semana) => {
          const tiras = tirasDeLaSemana(semana, visibles);
          const carriles = tiras.reduce((max, t) => Math.max(max, t.carril + 1), 0);
          // Cada semana es una grilla de 7 columnas con tres franjas: arriba
          // los números, en el medio un renglón por cada carril de tiras de
          // varios días, y abajo los eventos de un solo día de cada celda.
          // El fondo de cada día ocupa las tres franjas, así las tiras pasan
          // por encima de los bordes y se leen como una sola.
          return (
            <div
              key={semana[0]}
              className="grid grid-cols-7"
              style={{ gridTemplateRows: `auto repeat(${carriles}, auto) 1fr` }}
            >
              {semana.map((dia, i) => (
                <div
                  key={`fondo-${dia}`}
                  style={{ gridColumn: i + 1, gridRow: "1 / -1" }}
                  className={cn(
                    "min-h-32 border-b",
                    i !== 6 && "border-r",
                    claveMes(dia) !== mes && "bg-muted/30"
                  )}
                />
              ))}

              {semana.map((dia, i) => {
                const delMes = claveMes(dia) === mes;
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
                      onClick={() => abrirNuevo(dia)}
                      aria-label={`Agendar el ${nombreDia(dia)}`}
                      title="Agendar en este día"
                      className="rounded p-0.5 text-muted-foreground/40 transition-colors hover:bg-muted hover:text-foreground"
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
                  onClick={() => abrirEvento(t.evento)}
                  title={`${horarioEvento(t.evento)} · ${t.evento.titulo}${t.evento.proyectoNombre ? ` · ${t.evento.proyectoNombre}` : ""}`}
                  style={{ gridColumn: `${t.columna + 1} / span ${t.largo}`, gridRow: t.carril + 2 }}
                  className={cn(
                    "relative my-0.5 truncate px-2 py-1 text-left text-xs font-medium",
                    TIPO_EVENTO_POR_VALOR[t.evento.tipo].pastilla,
                    // Puntas redondeadas solo donde el evento empieza o
                    // termina de verdad: si sigue de la semana anterior o
                    // en la siguiente, la tira llega al borde, recta.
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
                return (
                  <div
                    key={`eventos-${dia}`}
                    style={{ gridColumn: i + 1, gridRow: carriles + 2 }}
                    className="flex min-w-0 flex-col gap-1 px-1.5 pt-0.5 pb-1.5"
                  >
                    {deUnDia.slice(0, MAX_POR_CELDA).map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => abrirEvento(e)}
                        title={`${horarioEvento(e)} · ${e.titulo}${e.proyectoNombre ? ` · ${e.proyectoNombre}` : ""}`}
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
                    ))}
                    {deUnDia.length > MAX_POR_CELDA && (
                      <span className="px-1.5 text-xs text-muted-foreground">
                        +{deUnDia.length - MAX_POR_CELDA} más (ver abajo)
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">Agenda del mes</h3>
        {diasConEventos.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No hay eventos agendados en {nombreMes(mes)}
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

const esDeVariosDias = (e: EventoOpcion) => diasDelEvento(e).length > 1;

/** El pedazo de un evento de varios días que cae en una semana de la grilla. */
type Tira = {
  evento: EventoOpcion;
  /** 0 = lunes. */
  columna: number;
  /** Cuántos días de esta semana ocupa. */
  largo: number;
  /** Renglón dentro de la franja de tiras, para que dos no se pisen. */
  carril: number;
  siguePrevia: boolean;
  sigueDespues: boolean;
};

/**
 * Corta los eventos de varios días en una tira por semana y les reparte
 * renglones: cada tira va al primer renglón libre en todos sus días, así dos
 * vacaciones que se pisan quedan una arriba de la otra.
 *
 * Las más largas se acomodan primero: si una corta tomara el primer renglón,
 * la larga quedaría más abajo en toda la semana por un solo día.
 */
function tirasDeLaSemana(semana: string[], eventos: EventoOpcion[]): Tira[] {
  const desde = semana[0];
  const hasta = semana[6];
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
    while (
      ocupados[carril]?.slice(p.columna, p.columna + p.largo).some(Boolean)
    ) {
      carril++;
    }
    ocupados[carril] ??= Array(7).fill(false);
    for (let c = p.columna; c < p.columna + p.largo; c++) ocupados[carril][c] = true;
    return { ...p, carril };
  });
}

const MESES = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));

/**
 * "2026 Diciembre", que al tocarlo abre un selector: arriba el año con sus
 * flechas, abajo los doce meses. Así ir a algo de hace dos años son tres
 * clics y no veinticuatro.
 */
function SelectorMes({ mes }: { mes: string }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const anioActual = Number(mes.slice(0, 4));
  // El año que se está mirando adentro del selector, que puede no ser el del
  // mes en pantalla mientras se busca.
  const [anio, setAnio] = useState(anioActual);

  const ir = (destino: string) => {
    setAbierto(false);
    router.push(`/calendario?mes=${destino}`);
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
