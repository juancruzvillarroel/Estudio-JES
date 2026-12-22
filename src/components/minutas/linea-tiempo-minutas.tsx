"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, FileAudio, Mic, NotebookPen, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { asignarObraMinuta, eliminarMinuta } from "@/actions/minutas";
import { NotaMinutaDialog } from "./nota-minuta-dialog";
import {
  CATEGORIAS_MINUTA,
  esDecision,
  formatDiaMinuta,
  infoCategoria,
  type CategoriaMinuta,
  type MinutaOpcion,
} from "@/lib/minutas";
import { cn } from "@/lib/utils";

type Obra = { id: string; nombre: string };
type FiltroCategoria = "" | "DECISIONES" | CategoriaMinuta;

const SELECT = "h-9 rounded-lg border border-input bg-background px-2.5 text-base md:text-sm";

/**
 * La "agenda" de minutas: un punteado por día, del más nuevo al más viejo. La
 * usan la página /minutas (todas las obras) y la sección de cada obra.
 *
 * Arriba, el botón de nota manual y los filtros. Las decisiones llevan su
 * etiqueta y tienen filtro y contador propios: son lo que no hay que olvidar.
 * Los filtros se aplican en el cliente porque son pocas minutas y así
 * responden al instante.
 */
export function LineaTiempoMinutas({
  minutas,
  obras,
  obraFija,
  obraInicial,
  hoy,
  usuarioId,
  esAdmin,
}: {
  minutas: MinutaOpcion[];
  /** Para elegir la obra en la nota manual y para asignar las que llegaron sin obra. */
  obras: Obra[];
  /** Dentro de la sección de una obra: no hay filtro de obra y la nota ya va a esa obra. */
  obraFija?: string;
  obraInicial?: string | null;
  hoy: string;
  usuarioId: string;
  esAdmin: boolean;
}) {
  const router = useRouter();
  const [notaAbierta, setNotaAbierta] = useState(false);
  const [obraId, setObraId] = useState(obraInicial ?? "");
  const [categoria, setCategoria] = useState<FiltroCategoria>("");
  const [busqueda, setBusqueda] = useState("");

  const sinObra = minutas.filter((m) => !m.proyectoId).length;

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return minutas.filter((m) => {
      if (obraId === "SIN_OBRA" ? m.proyectoId : obraId && m.proyectoId !== obraId) return false;
      if (categoria === "DECISIONES" ? !esDecision(m.categoria) : categoria && m.categoria !== categoria) {
        return false;
      }
      return (
        !q ||
        (m.proyectoNombre ?? "").toLowerCase().includes(q) ||
        m.puntos.some((p) => p.texto.toLowerCase().includes(q)) ||
        (m.textoOriginal ?? "").toLowerCase().includes(q)
      );
    });
  }, [minutas, obraId, categoria, busqueda]);

  const decisiones = useMemo(
    () => minutas.filter((m) => (!obraId || m.proyectoId === obraId) && esDecision(m.categoria)).length,
    [minutas, obraId]
  );

  // Agrupadas por día, manteniendo el orden (ya vienen de la más nueva a la
  // más vieja desde el servidor).
  const porDia = useMemo(() => {
    const grupos: { dia: string; minutas: MinutaOpcion[] }[] = [];
    for (const m of filtradas) {
      const ultimo = grupos[grupos.length - 1];
      if (ultimo?.dia === m.fecha) ultimo.minutas.push(m);
      else grupos.push({ dia: m.fecha, minutas: [m] });
    }
    return grupos;
  }, [filtradas]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" className="h-10 px-4" onClick={() => setNotaAbierta(true)}>
            <Plus />
            Nueva nota
          </Button>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Mic className="h-3.5 w-3.5" />O tocá el micrófono de abajo y contalo de viva voz.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {!obraFija && (
            <select
              value={obraId}
              onChange={(e) => setObraId(e.target.value)}
              aria-label="Filtrar por obra"
              className={SELECT}
            >
              <option value="">Todas las obras</option>
              {sinObra > 0 && <option value="SIN_OBRA">Sin obra asignada ({sinObra})</option>}
              {obras.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nombre}
                </option>
              ))}
            </select>
          )}
          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar en las minutas"
              className="h-9 pl-8"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Filtro activo={categoria === ""} onClick={() => setCategoria("")}>
              Todo
            </Filtro>
            <Filtro activo={categoria === "DECISIONES"} onClick={() => setCategoria("DECISIONES")}>
              Decisiones ({decisiones})
            </Filtro>
            {CATEGORIAS_MINUTA.filter((c) => esDecision(c.clave)).map((c) => (
              <Filtro key={c.clave} activo={categoria === c.clave} onClick={() => setCategoria(c.clave)}>
                {c.label.replace("Decisión de ", "De ")}
              </Filtro>
            ))}
          </div>
        </div>

        {!obraFija && sinObra > 0 && obraId !== "SIN_OBRA" && (
          <button
            type="button"
            onClick={() => setObraId("SIN_OBRA")}
            className="flex items-center gap-2 self-start rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-left text-sm text-warning"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {sinObra === 1
              ? "Hay 1 minuta por audio sin obra asignada. Tocá para verla."
              : `Hay ${sinObra} minutas por audio sin obra asignada. Tocá para verlas.`}
          </button>
        )}
      </div>

      {porDia.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-12 text-center text-muted-foreground">
          <NotebookPen className="h-8 w-8" />
          <p className="text-sm">
            {minutas.length === 0 ? "Todavía no hay minutas cargadas." : "Ninguna minuta coincide con el filtro."}
          </p>
        </div>
      ) : (
        <ol className="flex flex-col gap-6">
          {porDia.map((grupo) => (
            <li key={grupo.dia} className="flex flex-col gap-3">
              <h3 className="sticky top-14 z-10 bg-background/95 py-1 text-sm font-semibold backdrop-blur first-letter:uppercase md:top-0">
                {formatDiaMinuta(grupo.dia)}
              </h3>
              <div className="flex flex-col gap-3 border-l-2 border-border pl-4">
                {grupo.minutas.map((m) => (
                  <TarjetaMinuta
                    key={m.id}
                    minuta={m}
                    mostrarObra={!obraFija}
                    obras={obras}
                    puedeBorrar={esAdmin || m.autorId === usuarioId}
                    onCambio={() => router.refresh()}
                  />
                ))}
              </div>
            </li>
          ))}
        </ol>
      )}

      <NotaMinutaDialog
        open={notaAbierta}
        onOpenChange={setNotaAbierta}
        obras={obras}
        obraFija={obraFija}
        hoy={hoy}
        onGuardada={() => router.refresh()}
      />
    </div>
  );
}

function Filtro({
  activo,
  onClick,
  children,
}: {
  activo: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      className={cn(
        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
        activo ? "border-foreground bg-foreground text-background" : "text-muted-foreground hover:bg-muted"
      )}
    >
      {children}
    </button>
  );
}

function TarjetaMinuta({
  minuta,
  mostrarObra,
  obras,
  puedeBorrar,
  onCambio,
}: {
  minuta: MinutaOpcion;
  mostrarObra: boolean;
  obras: Obra[];
  puedeBorrar: boolean;
  onCambio: () => void;
}) {
  const [asignando, startAsignar] = useTransition();
  const [cambiandoObra, setCambiandoObra] = useState(false);
  const categoria = infoCategoria(minuta.categoria);
  const sinProcesar = minuta.audioUrl && minuta.puntos.length === 0;

  function asignar(proyectoId: string) {
    if (!proyectoId) return;
    startAsignar(async () => {
      const r = await asignarObraMinuta(minuta.id, proyectoId);
      if (!r.success) toast.error(r.error);
      else {
        toast.success(`Asignada a ${r.item.proyectoNombre}.`);
        setCambiandoObra(false);
        onCambio();
      }
    });
  }

  return (
    <article className="relative flex flex-col gap-3 rounded-xl border bg-background p-4">
      {/* El punto sobre la línea de tiempo. */}
      <span className="absolute top-5 -left-[23px] h-3 w-3 rounded-full border-2 border-background bg-foreground" />

      <header className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {/* La obra se puede asignar (si la IA no la reconoció) o cambiar (si
              la reconoció mal) con el mismo selector. Con obra, se ve como
              texto y el selector aparece al tocar "cambiar". */}
          {mostrarObra &&
            (minuta.proyectoId && !cambiandoObra ? (
              <p className="flex items-baseline gap-2 text-xs font-semibold tracking-wide uppercase">
                {minuta.proyectoNombre}
                <button
                  type="button"
                  onClick={() => setCambiandoObra(true)}
                  className="font-normal tracking-normal text-muted-foreground normal-case underline-offset-2 hover:underline"
                >
                  cambiar
                </button>
              </p>
            ) : (
              <select
                defaultValue=""
                disabled={asignando}
                onChange={(e) => asignar(e.target.value)}
                onBlur={() => setCambiandoObra(false)}
                autoFocus={cambiandoObra}
                aria-label="Asignar obra"
                className={cn(
                  "h-8 max-w-56 rounded-lg border px-2 text-sm",
                  minuta.proyectoId ? "border-input bg-background" : "border-warning/50 bg-warning/10 text-warning"
                )}
              >
                <option value="" disabled>
                  {minuta.proyectoId ? "Elegí la obra correcta…" : "Sin obra · asignar…"}
                </option>
                {obras
                  .filter((o) => o.id !== minuta.proyectoId)
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.nombre}
                    </option>
                  ))}
              </select>
            ))}
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {esDecision(minuta.categoria) && (
              <span className={cn("rounded-full border px-2 py-0.5 font-medium", categoria.clase)}>
                {categoria.label}
              </span>
            )}
            <span>
              {minuta.autorNombre ?? "Usuario dado de baja"}
              {minuta.audioUrl && " · por audio"}
            </span>
          </div>
        </div>
        {puedeBorrar && (
          <DeleteButton
            iconOnly
            confirmMessage="¿Borrar esta minuta? No se puede deshacer."
            action={async () => {
              const r = await eliminarMinuta(minuta.id);
              return r.success ? { success: true } : { error: r.error };
            }}
            onDeleted={onCambio}
          />
        )}
      </header>

      {sinProcesar ? (
        <p className="text-sm text-muted-foreground">
          La IA no pudo procesar este audio. Escuchalo abajo y, si hace falta, cargá una nota a mano.
        </p>
      ) : (
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm marker:text-muted-foreground">
          {minuta.puntos.map((p) => (
            <li key={p.id}>{p.texto}</li>
          ))}
        </ul>
      )}

      {minuta.audioUrl && (
        <details className="text-sm" open={Boolean(sinProcesar)}>
          <summary className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
            <FileAudio className="h-3.5 w-3.5" />
            Escuchar el audio
          </summary>
          <div className="mt-2 flex flex-col gap-2 rounded-lg bg-muted/40 p-3">
            <audio controls preload="none" src={minuta.audioUrl} className="w-full" />
            {minuta.textoOriginal && (
              <p className="whitespace-pre-wrap text-muted-foreground">{minuta.textoOriginal}</p>
            )}
          </div>
        </details>
      )}
    </article>
  );
}
