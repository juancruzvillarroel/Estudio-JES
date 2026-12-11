"use client";

import { useState } from "react";
import { colorRubro } from "@/components/flujo-fondos/informe-resumen";
import { cn, formatMontoMoneda } from "@/lib/utils";

export type RubroTorta = { etiqueta: string; total: number };

function formatPorcentaje(valor: number) {
  return `${valor.toLocaleString("es-AR", { maximumFractionDigits: 1 })}%`;
}

/** Medidas del dibujo, en unidades del viewBox (se escala solo con el ancho). */
const LADO = 200;
const RADIO = 76;
const GROSOR = 40;
const CIRCUNFERENCIA = 2 * Math.PI * RADIO;

/**
 * Torta del gasto por rubro, en dólares.
 *
 * Es una torta con el centro hueco: en el medio se lee el total o, al pasar el
 * mouse por un rubro (en la torta o en la lista), lo que gastó ese rubro y su
 * porcentaje. Así los rubros chicos, que en la torta son una rebanada finita,
 * se pueden leer igual desde la lista.
 *
 * Cada rebanada es un mismo círculo dibujado con un trazo cortado
 * (`stroke-dasharray`) que arranca donde terminó la anterior. Es más simple que
 * armar arcos a mano y se dibuja con un SVG común, sin sumar una librería de
 * gráficos para un solo gráfico. Los rubros llegan ordenados de mayor a menor,
 * así que las rebanadas siguen el sentido de las agujas del reloj desde arriba.
 */
export function TortaRubros({ rubros }: { rubros: RubroTorta[] }) {
  const [activo, setActivo] = useState<number | null>(null);
  const total = rubros.reduce((acc, r) => acc + r.total, 0);
  if (total <= 0) return null;

  // Cada rebanada arranca donde terminan las anteriores: su inicio es la suma
  // de los largos de las que van antes.
  const largos = rubros.map((r) => (r.total / total) * CIRCUNFERENCIA);
  const rebanadas = rubros.map((r, i) => ({
    ...r,
    i,
    largo: largos[i],
    inicio: largos.slice(0, i).reduce((acc, l) => acc + l, 0),
    porcentaje: (r.total / total) * 100,
  }));

  const elegido = activo !== null ? rebanadas[activo] : null;

  return (
    <div className="grid items-center gap-6 p-4 md:grid-cols-[minmax(0,240px)_1fr]">
      <div className="relative mx-auto w-full max-w-[240px]">
        <svg
          viewBox={`0 0 ${LADO} ${LADO}`}
          className="w-full -rotate-90"
          role="img"
          aria-label="Gasto por rubro"
        >
          {rebanadas.map((s) => (
            <circle
              key={s.etiqueta}
              cx={LADO / 2}
              cy={LADO / 2}
              r={RADIO}
              fill="none"
              stroke={colorRubro(s.i)}
              strokeWidth={activo === s.i ? GROSOR + 8 : GROSOR}
              strokeDasharray={`${s.largo} ${CIRCUNFERENCIA - s.largo}`}
              strokeDashoffset={-s.inicio}
              className={cn(
                "cursor-pointer transition-[opacity,stroke-width] duration-150",
                activo !== null && activo !== s.i && "opacity-30"
              )}
              onMouseEnter={() => setActivo(s.i)}
              onMouseLeave={() => setActivo(null)}
            >
              <title>{`${s.etiqueta}: ${formatMontoMoneda(s.total, "USD")} (${formatPorcentaje(s.porcentaje)})`}</title>
            </circle>
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-14 text-center">
          <p className="line-clamp-2 text-[11px] leading-tight text-muted-foreground">
            {elegido ? elegido.etiqueta : "Gasto total"}
          </p>
          <p className="text-base font-semibold tabular-nums">
            {formatMontoMoneda(elegido ? elegido.total : total, "USD")}
          </p>
          {elegido && (
            <p className="text-[11px] tabular-nums text-muted-foreground">
              {formatPorcentaje(elegido.porcentaje)}
            </p>
          )}
        </div>
      </div>

      {/* En columnas (y no en grilla) para que el ranking se lea hacia abajo:
          en una grilla de dos el orden iba en zigzag de un lado al otro. */}
      <ul className="gap-x-6 sm:columns-2">
        {rebanadas.map((s) => (
          <li
            key={s.etiqueta}
            onMouseEnter={() => setActivo(s.i)}
            onMouseLeave={() => setActivo(null)}
            className={cn(
              "flex break-inside-avoid items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors",
              activo === s.i && "bg-muted"
            )}
          >
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: colorRubro(s.i) }}
            />
            <span className="min-w-0 flex-1 truncate text-xs" title={s.etiqueta}>
              {s.etiqueta}
            </span>
            <span className="shrink-0 text-xs font-medium tabular-nums">
              {formatMontoMoneda(s.total, "USD")}
            </span>
            <span className="w-11 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">
              {formatPorcentaje(s.porcentaje)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
