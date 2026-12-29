"use client";

import { useState } from "react";
import { ChevronDown, Pencil, Plus, TriangleAlert } from "lucide-react";

import { eliminarPedidoPresupuesto } from "@/actions/presupuestos-proveedor";
import { ComparativaTabla } from "@/components/presupuestos/comparativa-tabla";
import { PedidoDialog } from "@/components/presupuestos/pedido-dialog";
import {
  PresupuestoDialog,
  type ProveedorPresupuesto,
} from "@/components/presupuestos/presupuesto-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeleteButton } from "@/components/ui/delete-button";
import { formatCantidad } from "@/lib/computos";
import {
  tituloPedido,
  type ComputoDisponible,
  type PedidoPresupuestoOpcion,
} from "@/lib/presupuestos-proveedor";
import { cn } from "@/lib/utils";

/**
 * La lista de pedidos de cotización de la obra. Cada uno se abre y muestra la
 * comparativa de lo que contestaron los proveedores.
 */
export function PresupuestosBoard({
  proyectoId,
  proyectoNombre,
  pedidos,
  rubros,
  proveedores,
  cantidadesHoy,
  computo,
  hoy,
}: {
  proyectoId: string;
  proyectoNombre: string;
  pedidos: PedidoPresupuestoOpcion[];
  rubros: { id: string; nombre: string }[];
  proveedores: ProveedorPresupuesto[];
  /** Lo que da hoy el cómputo para cada ítem, por id. */
  cantidadesHoy: Record<string, { cantidad: number | null; unidad: string }>;
  /** Lo computado en la obra, para traerlo a un pedido. */
  computo: ComputoDisponible;
  /** "AAAA-MM-DD", para saber qué presupuestos vencieron. */
  hoy: string;
}) {
  const [abierto, setAbierto] = useState<string | null>(
    pedidos.length === 1 ? pedidos[0].id : null
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Traé los ítems de un rubro del cómputo y cargá los precios que te pasaron. Lo que se
          exporta desde Presupuestar aparece acá solo.
        </p>
        <PedidoDialog
          proyectoId={proyectoId}
          rubros={rubros}
          computo={computo}
          onCreado={setAbierto}
          trigger={
            <Button type="button" variant="outline" size="sm">
              <Plus className="h-3.5 w-3.5" />
              Nuevo pedido
            </Button>
          }
        />
      </div>

      {pedidos.length === 0 && (
        <div className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
          Todavía no hay pedidos de presupuesto. Tocá Nuevo pedido y elegí un rubro para traer
          sus ítems del cómputo.
        </div>
      )}

      {pedidos.map((pedido) => {
        const estaAbierto = abierto === pedido.id;
        const elegido = pedido.presupuestos.find((p) => p.id === pedido.elegidoId);
        const cambiados = pedido.items.filter((i) => {
          if (!i.computoItemId) return false;
          const ahora = cantidadesHoy[i.computoItemId];
          // La unidad también cuenta: un ítem puede pasar de pedirse en palets a m².
          return (
            ahora !== undefined && (ahora.cantidad !== i.cantidad || ahora.unidad !== i.unidad)
          );
        });
        return (
          <div key={pedido.id} className="rounded-md border">
            <button
              type="button"
              aria-expanded={estaAbierto}
              onClick={() => setAbierto(estaAbierto ? null : pedido.id)}
              className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{tituloPedido(pedido)}</span>
                <span className="block text-xs text-muted-foreground">
                  {new Date(pedido.creadoEl).toLocaleDateString("es-AR", {
                    timeZone: "America/Argentina/Buenos_Aires",
                  })}{" "}
                  · {pedido.items.length} {pedido.items.length === 1 ? "ítem" : "ítems"}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {elegido ? (
                  <Badge variant="success">{elegido.proveedorNombre}</Badge>
                ) : (
                  <Badge variant={pedido.presupuestos.length > 0 ? "secondary" : "outline"}>
                    {pedido.presupuestos.length === 0
                      ? "Sin respuestas"
                      : `${pedido.presupuestos.length} ${
                          pedido.presupuestos.length === 1 ? "presupuesto" : "presupuestos"
                        }`}
                  </Badge>
                )}
                <ChevronDown
                  className={cn("h-4 w-4 transition-transform", estaAbierto && "rotate-180")}
                />
              </span>
            </button>

            {estaAbierto && (
              <div className="flex flex-col gap-3 border-t p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <PresupuestoDialog
                    pedido={pedido}
                    proveedores={proveedores}
                    hoy={hoy}
                    trigger={
                      <Button type="button" size="sm">
                        <Plus className="h-3.5 w-3.5" />
                        Cargar presupuesto
                      </Button>
                    }
                  />
                  <PedidoDialog
                    proyectoId={proyectoId}
                    rubros={rubros}
                    computo={computo}
                    pedido={pedido}
                    trigger={
                      <Button type="button" variant="outline" size="sm">
                        <Pencil className="h-3.5 w-3.5" />
                        Editar pedido
                      </Button>
                    }
                  />
                  <span className="ml-auto">
                    <DeleteButton
                      iconOnly
                      action={async () => {
                        const r = await eliminarPedidoPresupuesto(pedido.id);
                        return r.success ? { success: true } : { error: r.error };
                      }}
                      confirmMessage={
                        pedido.presupuestos.length > 0
                          ? `Se borra el pedido con todo lo que contestaron los proveedores (${pedido.presupuestos.length}). No se puede deshacer. ¿Seguir?`
                          : "¿Eliminar este pedido? No se puede deshacer."
                      }
                    />
                  </span>
                </div>

                {cambiados.length > 0 && (
                  <div className="flex gap-2 rounded-md bg-warning-bg p-2 text-xs text-warning">
                    <TriangleAlert className="h-4 w-4 shrink-0" />
                    <div>
                      El cómputo cambió desde que se pidió. Los precios se comparan con las
                      cantidades del pedido:
                      <ul className="mt-1">
                        {cambiados.map((i) => {
                          const ahora = cantidadesHoy[i.computoItemId!];
                          return (
                            <li key={i.id}>
                              {i.nombre}: se pidieron{" "}
                              {i.cantidad === null ? "—" : formatCantidad(i.cantidad)} {i.unidad} y hoy
                              son{" "}
                              {ahora.cantidad === null ? "—" : formatCantidad(ahora.cantidad)}{" "}
                              {ahora.unidad}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
                )}

                <ComparativaTabla
                  pedido={pedido}
                  proyectoNombre={proyectoNombre}
                  proveedores={proveedores}
                  hoy={hoy}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
