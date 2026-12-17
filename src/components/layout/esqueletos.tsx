import { cn } from "@/lib/utils";

/**
 * Piezas para los `loading.tsx` de cada pantalla.
 *
 * Existen por el celular: sin un `loading.tsx`, Next no tiene nada que mostrar
 * hasta que el servidor termina de consultar la base, así que al tocar un ícono
 * del menú la pantalla anterior se quedaba quieta uno o dos segundos y parecía
 * que la app se había trabado. Con estos esqueletos la pantalla nueva aparece
 * apenas se toca (el esqueleto se precarga junto con el link) y los datos
 * entran después.
 *
 * El título va escrito de verdad y no como una barra gris: es lo primero que
 * mira la persona para confirmar que entró adonde quería. Son server
 * components sin estado, así que no suman JavaScript al navegador.
 */

export function Bloque({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-md bg-muted", className)} />;
}

export function EncabezadoEsqueleto({
  titulo,
  subtitulo,
  conBoton = false,
}: {
  titulo: string;
  subtitulo?: string;
  conBoton?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-neutral-800 pb-4">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{titulo}</h1>
        {subtitulo && <p className="text-sm text-muted-foreground">{subtitulo}</p>}
      </div>
      {conBoton && <Bloque className="h-9 w-28 shrink-0" />}
    </div>
  );
}

/** Renglones de una lista o tabla, que es la forma de casi todas las pantallas. */
export function FilasEsqueleto({ filas = 8 }: { filas?: number }) {
  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: filas }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-md border p-3">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Bloque className="h-4 w-2/5" />
            <Bloque className="h-3 w-3/5" />
          </div>
          <Bloque className="h-5 w-16 shrink-0" />
        </div>
      ))}
    </div>
  );
}

/** Solapas de arriba (Movimientos / Stock, Proveedores / Rubros / Materiales). */
export function SolapasEsqueleto({ solapas }: { solapas: number }) {
  return (
    <div className="mt-6 flex w-full gap-1 rounded-lg bg-muted p-1 sm:w-fit">
      {Array.from({ length: solapas }, (_, i) => (
        <Bloque key={i} className="h-7 flex-1 bg-background/60 sm:w-24 sm:flex-none" />
      ))}
    </div>
  );
}

export function PantallaCargando({
  titulo,
  subtitulo,
  conBoton,
  solapas,
  filas,
}: {
  titulo: string;
  subtitulo?: string;
  conBoton?: boolean;
  solapas?: number;
  filas?: number;
}) {
  return (
    <div role="status" aria-label={`Cargando ${titulo}`}>
      <EncabezadoEsqueleto titulo={titulo} subtitulo={subtitulo} conBoton={conBoton} />
      {solapas ? <SolapasEsqueleto solapas={solapas} /> : null}
      <div className="mt-6">
        <FilasEsqueleto filas={filas} />
      </div>
    </div>
  );
}
