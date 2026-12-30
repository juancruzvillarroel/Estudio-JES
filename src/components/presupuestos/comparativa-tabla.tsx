"use client";

import { Fragment, useState, useTransition } from "react";
import { Check, FileSpreadsheet, FileText, Paperclip, Pencil } from "lucide-react";
import { toast } from "sonner";

import { elegirPresupuestoProveedor } from "@/actions/presupuestos-proveedor";
import {
  abrirInformeComparativa,
  descargarExcelComparativa,
} from "@/components/presupuestos/informe-comparativa";
import {
  PresupuestoDialog,
  type ProveedorPresupuesto,
} from "@/components/presupuestos/presupuesto-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCantidad } from "@/lib/computos";
import {
  agruparPorSeccion,
  comparar,
  formatMasCaro,
  hayDiferencias,
  masCaro,
  totalMasCaro,
  type PedidoPresupuestoOpcion,
} from "@/lib/presupuestos-proveedor";
import { cn, formatFecha, formatMontoMoneda } from "@/lib/utils";

/** El "+12,5%" que va debajo de un precio que no es el mejor. */
function Diferencia({ fraccion }: { fraccion: number | null }) {
  if (fraccion === null) return null;
  return <div className="text-xs font-normal text-error">{formatMasCaro(fraccion)}</div>;
}

/** Una columna por presupuesto y una fila por ítem, con el mejor precio en verde. */
export function ComparativaTabla({
  pedido,
  proyectoNombre,
  proveedores,
  hoy,
}: {
  pedido: PedidoPresupuestoOpcion;
  proyectoNombre: string;
  proveedores: ProveedorPresupuesto[];
  hoy: string;
}) {
  const [conIva, setConIva] = useState(true);
  const [pending, startTransition] = useTransition();
  const c = comparar(pedido, conIva);
  const hayPresupuestos = c.columnas.length > 0;
  const plata = (n: number) => formatMontoMoneda(n, c.moneda);

  const elegir = (id: string | null) =>
    startTransition(async () => {
      const r = await elegirPresupuestoProveedor(pedido.id, id);
      if (!r.success) toast.error(r.error);
    });

  const convertidos = c.columnas.filter((x) => x.presupuesto.moneda !== c.moneda);

  return (
    <div className="flex flex-col gap-2">
      {hayPresupuestos && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex rounded-lg border p-0.5" role="group" aria-label="Base de IVA">
            {[true, false].map((valor) => (
              <button
                key={String(valor)}
                type="button"
                aria-pressed={conIva === valor}
                onClick={() => setConIva(valor)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs",
                  conIva === valor ? "bg-foreground text-background" : "text-muted-foreground"
                )}
              >
                {valor ? "Con IVA" : "Sin IVA"}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                descargarExcelComparativa(proyectoNombre, pedido, c).catch(() =>
                  toast.error("No se pudo generar el Excel. Probá de nuevo.")
                )
              }
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Excel
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => abrirInformeComparativa(proyectoNombre, pedido, c)}
            >
              <FileText className="h-3.5 w-3.5" />
              PDF
            </Button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b bg-muted/50 align-top">
              <th className="min-w-44 p-2 text-left font-medium">Ítem</th>
              <th className="p-2 text-right font-medium whitespace-nowrap">Cantidad</th>
              {c.columnas.map(({ presupuesto: p, faltan }) => {
                const elegido = p.id === pedido.elegidoId;
                const vencido = p.validoHasta !== null && p.validoHasta < hoy;
                return (
                  <th
                    key={p.id}
                    className={cn(
                      "min-w-44 border-l p-2 text-right font-normal",
                      elegido && "bg-success-bg"
                    )}
                  >
                    <div className="font-medium">{p.proveedorNombre}</div>
                    <div className="text-xs text-muted-foreground">{formatFecha(p.fecha)}</div>
                    <div className="mt-1 flex flex-wrap justify-end gap-1">
                      {elegido && <Badge variant="success">Elegido</Badge>}
                      {faltan > 0 && <Badge variant="warning">Incompleto</Badge>}
                      {vencido && <Badge variant="error">Vencido</Badge>}
                    </div>
                    <div className="mt-1 flex items-center justify-end gap-1">
                      {p.archivoUrl && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          nativeButton={false}
                          render={
                            <a
                              href={p.archivoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Ver el archivo de ${p.proveedorNombre}`}
                            >
                              <Paperclip className="h-3.5 w-3.5" />
                            </a>
                          }
                        />
                      )}
                      <PresupuestoDialog
                        pedido={pedido}
                        proveedores={proveedores}
                        presupuesto={p}
                        hoy={hoy}
                        trigger={
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Editar el presupuesto de ${p.proveedorNombre}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        }
                      />
                      <Button
                        type="button"
                        variant={elegido ? "ghost" : "outline"}
                        size="xs"
                        disabled={pending}
                        onClick={() => elegir(elegido ? null : p.id)}
                      >
                        {!elegido && <Check />}
                        {elegido ? "Quitar" : "Elegir"}
                      </Button>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {agruparPorSeccion(pedido.items).map((grupo) => (
              <Fragment key={grupo.seccion ?? ""}>
                {grupo.seccion && (
                  <tr className="border-b bg-foreground/5">
                    <td
                      colSpan={2 + c.columnas.length}
                      className="px-2 py-1 text-xs font-semibold tracking-wide uppercase"
                    >
                      {grupo.seccion}
                    </td>
                  </tr>
                )}
                {grupo.items.map((item) => (
                  <tr key={item.id} className="border-b">
                    <td className="p-2">
                      {item.nombre}
                      {item.modelo && (
                        <div className="text-xs text-muted-foreground">{item.modelo}</div>
                      )}
                    </td>
                    <td className="p-2 text-right whitespace-nowrap tabular-nums">
                      {item.cantidad === null ? "—" : formatCantidad(item.cantidad)} {item.unidad}
                    </td>
                    {c.columnas.map((col) => {
                      const unitario = col.unitarios[item.id];
                      const mejor =
                        unitario !== undefined && unitario === c.mejorUnitario[item.id];
                      return (
                        <td
                          key={col.presupuesto.id}
                          className={cn(
                            "border-l p-2 text-right whitespace-nowrap tabular-nums",
                            col.presupuesto.id === pedido.elegidoId && "bg-success-bg/50"
                          )}
                        >
                          {unitario === undefined ? (
                            <span className="text-xs text-muted-foreground">
                              {col.presupuesto.totalCerrado !== null ? "—" : "no cotizó"}
                            </span>
                          ) : (
                            <>
                              <div className={cn(mejor && "font-semibold text-success")}>
                                {plata(unitario)}
                              </div>
                              <Diferencia fraccion={masCaro(unitario, c.mejorUnitario[item.id])} />
                              {col.totales[item.id] !== undefined && (
                                <div className="text-xs text-muted-foreground">
                                  {plata(col.totales[item.id])}
                                </div>
                              )}
                            </>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
          {hayPresupuestos && (
            <tfoot>
              {c.columnas.some((x) => x.extras > 0) && (
                <tr className="border-b">
                  <td className="p-2" colSpan={2}>
                    Adicionales
                  </td>
                  {c.columnas.map((x) => (
                    <td key={x.presupuesto.id} className="border-l p-2 text-right tabular-nums">
                      {x.extras > 0 ? plata(x.extras) : "—"}
                      {x.presupuesto.extras.length > 0 && (
                        <div className="text-xs text-muted-foreground">
                          {x.presupuesto.extras.map((e) => e.descripcion).join(", ")}
                        </div>
                      )}
                    </td>
                  ))}
                </tr>
              )}
              <tr className="border-t-2 border-foreground bg-muted/50 font-semibold">
                <td className="p-2" colSpan={2}>
                  Total {conIva ? "con IVA" : "sin IVA"}
                </td>
                {c.columnas.map((x) => (
                  <td
                    key={x.presupuesto.id}
                    className="border-l p-2 text-right whitespace-nowrap tabular-nums"
                  >
                    <div
                      className={cn(
                        x.faltan > 0 && "font-normal text-muted-foreground",
                        x.faltan === 0 && x.total === c.mejorTotal && "text-success"
                      )}
                    >
                      {plata(x.total)}
                    </div>
                    <Diferencia fraccion={totalMasCaro(x, c.mejorTotal)} />
                    {x.faltan > 0 && (
                      <div className="text-xs font-normal text-warning">
                        {x.faltan === 1 ? "falta 1 ítem" : `faltan ${x.faltan} ítems`}
                      </div>
                    )}
                    {x.presupuesto.totalCerrado !== null && (
                      <div className="text-xs font-normal text-muted-foreground">
                        precio cerrado
                      </div>
                    )}
                  </td>
                ))}
              </tr>
              {(
                [
                  ["Forma de pago", (p) => p.formaPago],
                  ["Plazo", (p) => p.plazo],
                  ["Válido hasta", (p) => p.validoHasta && formatFecha(p.validoHasta)],
                  ["Notas", (p) => p.notas],
                ] as [
                  string,
                  (p: PedidoPresupuestoOpcion["presupuestos"][number]) => string | null,
                ][]
              )
                .filter(([, leer]) => pedido.presupuestos.some((p) => leer(p)))
                .map(([etiqueta, leer]) => (
                  <tr key={etiqueta} className="border-t text-xs">
                    <td className="p-2 text-muted-foreground" colSpan={2}>
                      {etiqueta}
                    </td>
                    {pedido.presupuestos.map((p) => (
                      <td key={p.id} className="border-l p-2 text-right whitespace-pre-line">
                        {leer(p) ?? "—"}
                      </td>
                    ))}
                  </tr>
                ))}
            </tfoot>
          )}
        </table>
      </div>

      {hayDiferencias(c) && (
        <p className="text-xs text-muted-foreground">
          El porcentaje es cuánto más caro es que el mejor precio, que está en verde.
        </p>
      )}
      {convertidos.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Pasados a pesos:{" "}
          {convertidos
            .map(
              ({ presupuesto: p }) =>
                `${p.proveedorNombre} (dólar a ${formatMontoMoneda(p.tipoCambio ?? 0, "ARS")})`
            )
            .join(", ")}
          .
        </p>
      )}
    </div>
  );
}
