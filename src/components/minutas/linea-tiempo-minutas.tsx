"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FileAudio, NotebookPen, Search } from "lucide-react";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { eliminarMinuta } from "@/actions/minutas";
import { EtiquetaTipo } from "./asistente-minuta";
import {
  TIPOS_PUNTO,
  contarPuntos,
  formatDiaMinuta,
  type MinutaOpcion,
  type TipoPunto,
} from "@/lib/minutas";
import { cn } from "@/lib/utils";

/**
 * La "agenda" de minutas: un punteado por día, del más nuevo al más viejo.
 * La usan la página global (con filtro por obra) y la sección de cada obra.
 *
 * Los filtros se aplican en el cliente: son pocas minutas por obra y así
 * responden al instante, sin ir al servidor en cada tecla.
 */
export function LineaTiempoMinutas({
  minutas,
  mostrarObra,
  obras,
  obraInicial,
  usuarioId,
  esAdmin,
}: {
  minutas: MinutaOpcion[];
  /** En la vista global cada minuta dice de qué obra es; dentro de una obra, no hace falta. */
  mostrarObra: boolean;
  /** Si viene, se muestra el selector de obra (solo en la vista global). */
  obras?: { id: string; nombre: string }[];
  obraInicial?: string | null;
  usuarioId: string;
  esAdmin: boolean;
}) {
  const router = useRouter();
  const [obraId, setObraId] = useState(obraInicial ?? "");
  const [tipo, setTipo] = useState<TipoPunto | "">("");
  const [busqueda, setBusqueda] = useState("");

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return minutas
      .filter((m) => !obraId || m.proyectoId === obraId)
      .map((m) => {
        // Con un tipo elegido, cada minuta muestra solo esos puntos, y las que
        // no tienen ninguno desaparecen: sirve para ver "todos los pendientes".
        const puntos = tipo ? m.puntos.filter((p) => p.tipo === tipo) : m.puntos;
        return { ...m, puntos };
      })
      .filter((m) => !tipo || m.puntos.length > 0)
      .filter(
        (m) =>
          !q ||
          m.titulo.toLowerCase().includes(q) ||
          m.proyectoNombre.toLowerCase().includes(q) ||
          m.puntos.some((p) => p.texto.toLowerCase().includes(q))
      );
  }, [minutas, obraId, tipo, busqueda]);

  // Agrupadas por día, manteniendo el orden (ya vienen de la más nueva a la
  // más vieja desde el servidor).
  const porDia = useMemo(() => {
    const grupos: { dia: string; minutas: typeof filtradas }[] = [];
    for (const m of filtradas) {
      const ultimo = grupos[grupos.length - 1];
      if (ultimo?.dia === m.fecha) ultimo.minutas.push(m);
      else grupos.push({ dia: m.fecha, minutas: [m] });
    }
    return grupos;
  }, [filtradas]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        {obras && (
          <select
            value={obraId}
            onChange={(e) => setObraId(e.target.value)}
            aria-label="Filtrar por obra"
            className="h-9 rounded-lg border border-input bg-background px-2.5 text-base md:text-sm"
          >
            <option value="">Todas las obras</option>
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
          <FiltroTipo activo={tipo === ""} onClick={() => setTipo("")}>
            Todo
          </FiltroTipo>
          {TIPOS_PUNTO.map((t) => (
            <FiltroTipo key={t.clave} activo={tipo === t.clave} onClick={() => setTipo(t.clave)} clase={t.clase}>
              {t.plural}
            </FiltroTipo>
          ))}
        </div>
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
                    mostrarObra={mostrarObra}
                    puedeBorrar={esAdmin || m.autorId === usuarioId}
                    onBorrada={() => router.refresh()}
                  />
                ))}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function FiltroTipo({
  activo,
  onClick,
  clase,
  children,
}: {
  activo: boolean;
  onClick: () => void;
  clase?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      className={cn(
        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
        activo ? (clase ?? "border-foreground bg-foreground text-background") : "text-muted-foreground hover:bg-muted"
      )}
    >
      {children}
    </button>
  );
}

function TarjetaMinuta({
  minuta,
  mostrarObra,
  puedeBorrar,
  onBorrada,
}: {
  minuta: MinutaOpcion;
  mostrarObra: boolean;
  puedeBorrar: boolean;
  onBorrada: () => void;
}) {
  const cuenta = contarPuntos(minuta.puntos);
  return (
    <article className="relative flex flex-col gap-3 rounded-xl border bg-background p-4">
      {/* El punto sobre la línea de tiempo, a la altura del título. */}
      <span className="absolute top-5 -left-[23px] h-3 w-3 rounded-full border-2 border-background bg-foreground" />

      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {mostrarObra && (
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {minuta.proyectoNombre}
            </p>
          )}
          <h4 className="font-semibold">{minuta.titulo}</h4>
          <p className="text-xs text-muted-foreground">
            {minuta.autorNombre ?? "Usuario dado de baja"}
            {minuta.audioUrl && " · por audio"}
            {TIPOS_PUNTO.filter((t) => cuenta[t.clave] > 0)
              .map((t) => ` · ${cuenta[t.clave]} ${(cuenta[t.clave] === 1 ? t.label : t.plural).toLowerCase()}`)
              .join("")}
          </p>
        </div>
        {puedeBorrar && (
          <DeleteButton
            iconOnly
            confirmMessage={`¿Borrar la minuta "${minuta.titulo}"? No se puede deshacer.`}
            action={async () => {
              const r = await eliminarMinuta(minuta.id);
              return r.success ? { success: true } : { error: r.error };
            }}
            onDeleted={onBorrada}
          />
        )}
      </header>

      <ul className="flex flex-col gap-2">
        {minuta.puntos.map((p) => (
          <li key={p.id} className="flex items-start gap-2 text-sm">
            <EtiquetaTipo tipo={p.tipo} className="mt-0.5 w-[76px] justify-center" />
            <span className="min-w-0 flex-1">{p.texto}</span>
          </li>
        ))}
      </ul>

      {(minuta.textoOriginal || minuta.audioUrl) && (
        <details className="text-sm">
          <summary className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
            <FileAudio className="h-3.5 w-3.5" />
            Ver lo que se contó
          </summary>
          <div className="mt-2 flex flex-col gap-2 rounded-lg bg-muted/40 p-3">
            {minuta.audioUrl && <audio controls preload="none" src={minuta.audioUrl} className="w-full" />}
            {minuta.textoOriginal && (
              <p className="whitespace-pre-wrap text-muted-foreground">{minuta.textoOriginal}</p>
            )}
          </div>
        </details>
      )}
    </article>
  );
}
