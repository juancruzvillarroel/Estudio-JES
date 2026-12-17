"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { marcarNotificacionesLeidas } from "@/actions/calendario";
import { cn } from "@/lib/utils";
import { TIPO_EVENTO_POR_VALOR, ZONA_HORARIA, horarioEvento, type EventoOpcion } from "@/lib/calendario";

export type NotificacionOpcion = {
  id: string;
  texto: string;
  url: string | null;
  leida: boolean;
  /** ISO. */
  createdAt: string;
};

const FECHA_AVISO = new Intl.DateTimeFormat("es-AR", {
  timeZone: ZONA_HORARIA,
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * La campanita de avisos. Arriba muestra lo que la persona tiene hoy (eso se
 * calcula, no se guarda) y abajo los avisos guardados: alguien agendó, cambió
 * o canceló algo que le toca.
 *
 * Abrirla marca todo como leído. Los que estaban sin leer al abrir se siguen
 * viendo resaltados mientras está abierta, para que se note cuáles eran nuevos.
 */
export function Campanita({
  notificaciones,
  sinLeer,
  hoy,
  variante,
}: {
  notificaciones: NotificacionOpcion[];
  sinLeer: number;
  /** Los eventos de hoy que le tocan a esta persona. */
  hoy: EventoOpcion[];
  /** En la barra lateral (fondo negro) o en la franja de arriba del celular. */
  variante: "lateral" | "movil";
}) {
  const [abierta, setAbierta] = useState(false);
  const [nuevasAlAbrir, setNuevasAlAbrir] = useState<Set<string>>(new Set());
  const [, startTransition] = useTransition();

  const handleOpenChange = (abrir: boolean) => {
    setAbierta(abrir);
    if (abrir && sinLeer > 0) {
      setNuevasAlAbrir(new Set(notificaciones.filter((n) => !n.leida).map((n) => n.id)));
      startTransition(async () => {
        await marcarNotificacionesLeidas();
      });
    }
  };

  const contador = sinLeer + hoy.length;
  const etiqueta =
    contador > 0
      ? `Avisos: ${sinLeer} sin leer, ${hoy.length} evento${hoy.length === 1 ? "" : "s"} hoy`
      : "Avisos";

  return (
    <Popover open={abierta} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        aria-label={etiqueta}
        title={etiqueta}
        className={cn(
          "relative flex items-center justify-center",
          variante === "lateral"
            ? "rounded-md p-1.5 text-neutral-300 hover:bg-neutral-800 hover:text-white"
            : "h-10 w-10 rounded-md text-white hover:bg-neutral-800"
        )}
      >
        <Bell className={variante === "lateral" ? "h-5 w-5" : "h-6 w-6"} />
        {sinLeer > 0 && (
          <span
            className={cn(
              "absolute flex h-4 min-w-4 items-center justify-center rounded-full bg-error px-1 text-[10px] font-semibold text-white",
              variante === "lateral" ? "-top-0.5 -right-0.5" : "top-0.5 right-0.5"
            )}
          >
            {sinLeer > 9 ? "9+" : sinLeer}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent
        side={variante === "lateral" ? "right" : "bottom"}
        align={variante === "lateral" ? "start" : "end"}
        className="flex max-h-[70vh] w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 overflow-y-auto"
      >
        <section className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold">Hoy</p>
            <Link
              href="/calendario"
              onClick={() => setAbierta(false)}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Ver calendario
            </Link>
          </div>
          {hoy.length === 0 ? (
            <p className="text-xs text-muted-foreground">No tenés nada agendado para hoy.</p>
          ) : (
            hoy.map((e) => (
              <div key={e.id} className="flex items-start gap-2 text-xs">
                <span
                  className={cn("mt-1 h-2 w-2 shrink-0 rounded-full", TIPO_EVENTO_POR_VALOR[e.tipo].punto)}
                />
                <span className="w-16 shrink-0 tabular-nums text-muted-foreground">
                  {horarioEvento(e)}
                </span>
                <span className="min-w-0 flex-1">
                  {e.titulo}
                  {e.proyectoNombre && (
                    <span className="text-muted-foreground"> · {e.proyectoNombre}</span>
                  )}
                </span>
              </div>
            ))
          )}
        </section>

        <section className="flex flex-col gap-1.5 border-t pt-3">
          <p className="text-xs font-semibold">Avisos</p>
          {notificaciones.length === 0 ? (
            <p className="text-xs text-muted-foreground">Sin avisos por ahora.</p>
          ) : (
            notificaciones.map((n) => {
              const contenido = (
                <>
                  <span>{n.texto}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {FECHA_AVISO.format(new Date(n.createdAt))}
                  </span>
                </>
              );
              const clases = cn(
                "flex flex-col gap-0.5 rounded-md px-2 py-1.5 text-xs",
                nuevasAlAbrir.has(n.id) ? "bg-muted font-medium" : "text-muted-foreground"
              );
              return n.url ? (
                <Link
                  key={n.id}
                  href={n.url}
                  onClick={() => setAbierta(false)}
                  className={cn(clases, "hover:bg-muted")}
                >
                  {contenido}
                </Link>
              ) : (
                <div key={n.id} className={clases}>
                  {contenido}
                </div>
              );
            })
          )}
        </section>
      </PopoverContent>
    </Popover>
  );
}
