"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/flujo-fondos/panel";
import {
  calcularHonorarios,
  type HonorarioPorMoneda,
  type RubroHonorarios,
} from "@/lib/honorarios";
import type { MovimientoFondoOpcion } from "@/lib/flujo-fondos";
import { cn, formatFecha, formatMontoMoneda } from "@/lib/utils";

/**
 * Cuántos gastos de la base se ven de entrada. En una obra en marcha el período
 * junta decenas de gastos y la lista entera empujaba el resto del resumen muy
 * abajo; para revisar la cuenta alcanza con los últimos, y el resto se despliega.
 */
const GASTOS_VISIBLES = 5;

function Aviso({ children }: { children: React.ReactNode }) {
  return <p className="p-4 text-sm text-muted-foreground">{children}</p>;
}

/**
 * Lo que se cobra en una moneda: el monto arriba, y debajo los gastos que lo
 * forman para poder revisar la cuenta renglón por renglón.
 */
function BloqueMoneda({
  honorario,
  porcentaje,
}: {
  honorario: HonorarioPorMoneda;
  porcentaje: number;
}) {
  const { moneda, desde, base, monto, gastos } = honorario;
  const [verTodos, setVerTodos] = useState(false);

  // La calculadora los devuelve del más viejo al más nuevo. Acá se muestran al
  // revés, igual que la solapa Gastos, para que los que quedan a la vista
  // sean los últimos cargados, que son los que uno quiere revisar.
  const recientes = [...gastos].reverse();
  const visibles = verTodos ? recientes : recientes.slice(0, GASTOS_VISIBLES);
  const ocultos = recientes.length - visibles.length;

  return (
    // Cada moneda es una columna con su lista abajo; la base va al pie con
    // `mt-auto` para que, si una columna tiene menos gastos, las dos bases
    // queden a la misma altura y se puedan comparar de un vistazo.
    <div className="flex flex-col gap-3 p-4">
      <div>
        <p className="text-xs text-muted-foreground">
          A cobrar en {moneda === "ARS" ? "pesos" : "dólares"}
        </p>
        <p className="text-2xl font-semibold tabular-nums">
          {formatMontoMoneda(monto ?? 0, moneda)}
        </p>
        <p className="text-[11px] text-muted-foreground">
          {porcentaje.toLocaleString("es-AR", { maximumFractionDigits: 2 })}% sobre{" "}
          {formatMontoMoneda(base, moneda)}
        </p>
        {/* El período de cada moneda es distinto, así que la fecha del último
            cobro va en cada columna y no en el encabezado del panel. */}
        <p className="mt-1 text-[11px] text-muted-foreground">
          {gastos.length} {gastos.length === 1 ? "gasto" : "gastos"} ·{" "}
          {desde ? `desde el ${formatFecha(desde)}` : "toda la obra"}
        </p>
      </div>

      <div className="flex flex-1 flex-col gap-2 border-t pt-3">
        <p className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
          Gastos que forman la base
        </p>
        <ul className="flex flex-col divide-y">
          {visibles.map((g) => (
            // La fecha va debajo de la descripción y no en su propia columna:
            // con pesos y dólares lado a lado cada columna es angosta, y la
            // fecha a la izquierda dejaba la descripción reducida a dos palabras.
            <li key={g.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs" title={g.descripcion || undefined}>
                  {g.descripcion || g.rubroNombre || "Sin descripción"}
                </p>
                <p className="text-[10px] tabular-nums text-muted-foreground">
                  {formatFecha(g.fecha)}
                </p>
              </div>
              <span className="shrink-0 text-right text-xs font-medium tabular-nums">
                {formatMontoMoneda(g.monto, g.moneda)}
              </span>
            </li>
          ))}
        </ul>
        {recientes.length > GASTOS_VISIBLES && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-start text-xs text-muted-foreground"
            onClick={() => setVerTodos((v) => !v)}
          >
            {verTodos
              ? "Ver menos"
              : `Ver ${ocultos === 1 ? "1 gasto más" : `${ocultos} gastos más`}`}
          </Button>
        )}
        <div className="mt-auto flex items-baseline justify-between gap-2 border-t pt-2.5 text-xs">
          <span className="text-muted-foreground">Base</span>
          <span className="font-semibold tabular-nums">{formatMontoMoneda(base, moneda)}</span>
        </div>
      </div>
    </div>
  );
}

export function HonorariosPanel({
  movimientos,
  rubros,
  porcentaje,
}: {
  /**
   * Todos los movimientos de la obra, sin el filtro de fechas del resumen: el
   * período de los honorarios lo marca el último cobro, no el rango que se
   * esté mirando arriba.
   */
  movimientos: MovimientoFondoOpcion[];
  rubros: RubroHonorarios[];
  porcentaje: number | null;
}) {
  const calculo = calcularHonorarios({ movimientos, rubros, porcentaje });

  if (!calculo.configurado) {
    return (
      <Panel className="h-full" titulo="Honorarios del estudio">
        <Aviso>
          Marcá cuál es el rubro de honorarios desde{" "}
          <span className="font-medium">Proveedores → Rubros</span> para que se calcule solo.
        </Aviso>
      </Panel>
    );
  }

  if (calculo.porcentaje === null) {
    return (
      <Panel className="h-full" titulo="Honorarios del estudio">
        <Aviso>
          Cargá el porcentaje de honorarios de esta obra en la pestaña{" "}
          <span className="font-medium">Datos del proyecto</span> para ver cuánto corresponde
          cobrar.
        </Aviso>
      </Panel>
    );
  }

  const porcentajeCargado = calculo.porcentaje;

  return (
    <Panel
      className="flex h-full flex-col"
      titulo="Honorarios del estudio"
      descripcion="Cada moneda se liquida por separado, desde su último cobro"
    >
      {calculo.porMoneda.length === 0 ? (
        <Aviso>No hay gastos nuevos desde el último honorario.</Aviso>
      ) : (
        // Cada moneda es un honorario aparte, no dos partes de uno solo: los
        // gastos en pesos se cobran en pesos y los de dólares en dólares, sin
        // convertir. Por eso van en columnas separadas por una línea, y no
        // sumados. En pantallas angostas las columnas se apilan.
        <div
          className={cn(
            "grid flex-1 divide-y sm:divide-y-0",
            calculo.porMoneda.length > 1 && "sm:grid-cols-2 sm:divide-x"
          )}
        >
          {calculo.porMoneda.map((honorario) => (
            <BloqueMoneda
              key={honorario.moneda}
              honorario={honorario}
              porcentaje={porcentajeCargado}
            />
          ))}
        </div>
      )}
    </Panel>
  );
}
