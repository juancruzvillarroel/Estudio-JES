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
  // Para la agenda de abajo, solo los días de este mes que tienen algo.
  const diasConEventos = [...porDia.keys()].filter((d) => claveMes(d) === mes).sort();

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
        <div className="grid grid-cols-7">
          {dias.map((dia, i) => {
            const delMes = claveMes(dia) === mes;
            const esHoy = dia === hoy;
            const delDia = porDia.get(dia) ?? [];
            return (
              <div
                key={dia}
                className={cn(
                  "group flex min-h-32 flex-col gap-1 border-b p-1.5",
                  i % 7 !== 6 && "border-r",
                  !delMes && "bg-muted/30"
                )}
              >
                <div className="flex items-center justify-between">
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
                    className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                {delDia.slice(0, MAX_POR_CELDA).map((e) => (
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
                {delDia.length > MAX_POR_CELDA && (
                  <span className="px-1.5 text-xs text-muted-foreground">
                    +{delDia.length - MAX_POR_CELDA} más (ver abajo)
                  </span>
                )}
              </div>
            );
          })}
        </div>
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
                {porDia.get(dia)!.map((e) => (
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
