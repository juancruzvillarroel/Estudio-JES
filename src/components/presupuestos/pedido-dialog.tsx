"use client";

import { Fragment, useState, useTransition } from "react";
import { Calculator, Plus, X } from "lucide-react";
import { toast } from "sonner";

import { guardarPedidoPresupuesto } from "@/actions/presupuestos-proveedor";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TIPO_COMPUTO_LABEL, type TipoComputo } from "@/lib/computos";
import { formatMontoInicial, formatMontoWhileTyping, parseMontoTexto } from "@/lib/monto-input";
import {
  claveComputo,
  tituloPedido,
  type ComputoDisponible,
  type ItemDeComputo,
  type PedidoPresupuestoOpcion,
} from "@/lib/presupuestos-proveedor";

type Fila = {
  clave: string;
  id?: string;
  computoItemId: string | null;
  seccion: string | null;
  nombre: string;
  modelo: string | null;
  cantidad: string;
  unidad: string;
  /** Se trajo del cómputo en esta edición: si se cambia de rubro, se va. */
  traida?: boolean;
};

/** El 0 se escribe: en blanco querría decir "sin cantidad". */
const textoCantidad = (n: number | null) => (n === 0 ? "0" : formatMontoInicial(n ?? 0));

const enBlanco = (f: Fila) => !f.id && !f.nombre.trim() && !f.cantidad && !f.unidad.trim();

/** Si un renglón del cómputo ya está en la lista. Los materiales de placas no tienen id. */
const yaEsta = (filas: Fila[], item: ItemDeComputo) =>
  filas.some((f) =>
    item.computoItemId
      ? f.computoItemId === item.computoItemId
      : f.nombre === item.nombre && f.seccion === item.seccion
  );

const filaVacia = (seccion: string | null = null): Fila => ({
  clave: crypto.randomUUID(),
  computoItemId: null,
  seccion,
  nombre: "",
  modelo: null,
  cantidad: "",
  unidad: "",
});

function filasIniciales(pedido?: PedidoPresupuestoOpcion): Fila[] {
  if (!pedido) return [filaVacia()];
  return pedido.items.map((i) => ({
    ...i,
    clave: i.id,
    cantidad: textoCantidad(i.cantidad),
  }));
}

/** Alta de un pedido (del cómputo o a mano), o edición de la lista de uno ya guardado. */
export function PedidoDialog({
  proyectoId,
  rubros,
  computo,
  pedido,
  onCreado,
  trigger,
}: {
  proyectoId: string;
  rubros: { id: string; nombre: string }[];
  computo: ComputoDisponible;
  pedido?: PedidoPresupuestoOpcion;
  onCreado?: (id: string) => void;
  trigger: React.ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const [rubroId, setRubroId] = useState("");
  const [tipo, setTipo] = useState<TipoComputo>("MATERIALES");
  const [nombre, setNombre] = useState("");
  const [filas, setFilas] = useState<Fila[]>([]);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  const abrir = (abierto: boolean) => {
    setOpen(abierto);
    if (!abierto) return;
    setRubroId(pedido?.rubroId ?? "");
    setTipo(pedido?.tipo ?? "MATERIALES");
    setNombre(pedido?.nombre ?? "");
    setFilas(filasIniciales(pedido));
    setError(undefined);
  };

  const cambiar = (clave: string, cambio: Partial<Fila>) =>
    setFilas((prev) => prev.map((f) => (f.clave === clave ? { ...f, ...cambio } : f)));

  const delComputo = computo[claveComputo(rubroId, tipo)] ?? [];
  const porTraer = delComputo.filter((i) => !yaEsta(filas, i));
  const secciones = [...new Set(porTraer.map((i) => i.seccion))];

  const traer = (items: ItemDeComputo[]) =>
    setFilas((prev) => [
      ...prev.filter((f) => !enBlanco(f)),
      ...items.map((i) => ({
        ...i,
        clave: crypto.randomUUID(),
        cantidad: textoCantidad(i.cantidad),
        traida: true,
      })),
    ]);

  /** Al cambiar de rubro o de lado, lo traído del anterior ya no corresponde. */
  const soltarTraidas = () =>
    setFilas((prev) => {
      const quedan = prev.filter((f) => !f.traida);
      return quedan.length > 0 ? quedan : [filaVacia()];
    });

  const quitar = (fila: Fila) => {
    const conPrecio =
      fila.id !== undefined && pedido?.presupuestos.some((p) => fila.id! in p.precios);
    if (
      conPrecio &&
      !window.confirm(`"${fila.nombre}" ya tiene precios cargados, y se borran al guardar. ¿Quitarlo?`)
    ) {
      return;
    }
    setFilas((prev) => prev.filter((f) => f.clave !== fila.clave));
  };

  const guardar = (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    startTransition(async () => {
      const r = await guardarPedidoPresupuesto(pedido?.id ?? null, {
        proyectoId,
        rubroId,
        tipo,
        nombre,
        items: filas
          // Los renglones que quedaron en blanco no son un error, son de más.
          .filter((f) => !enBlanco(f))
          .map((f) => ({
            id: f.id,
            computoItemId: f.computoItemId,
            seccion: f.seccion,
            nombre: f.nombre,
            modelo: f.modelo,
            cantidad: f.cantidad.trim() === "" ? null : parseMontoTexto(f.cantidad),
            unidad: f.unidad,
          })),
      });
      if (!r.success) {
        setError(r.error);
        return;
      }
      toast.success("Pedido guardado.");
      setOpen(false);
      if (r.id) onCreado?.(r.id);
    });
  };

  return (
    <Dialog open={open} onOpenChange={abrir}>
      <DialogTrigger render={trigger} />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{pedido ? tituloPedido(pedido) : "Nuevo pedido de presupuesto"}</DialogTitle>
          <DialogDescription>
            {pedido
              ? "Cambiar una cantidad recalcula los totales de todos los presupuestos ya cargados."
              : "Elegí un rubro y traé sus ítems del cómputo, o escribilos a mano. Después se cargan los precios de cada proveedor."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={guardar} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {!pedido && (
              <>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="pedido-rubro">Rubro</Label>
                  <Select
                    value={rubroId}
                    onValueChange={(v) => {
                      setRubroId(String(v));
                      soltarTraidas();
                    }}
                    items={Object.fromEntries(rubros.map((r) => [r.id, r.nombre]))}
                  >
                    <SelectTrigger id="pedido-rubro" className="w-full">
                      <SelectValue placeholder="Elegí un rubro" />
                    </SelectTrigger>
                    <SelectContent>
                      {rubros.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.nombre}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="pedido-tipo">Qué se cotiza</Label>
                  <Select
                    value={tipo}
                    onValueChange={(v) => {
                      setTipo(v as TipoComputo);
                      soltarTraidas();
                    }}
                    items={TIPO_COMPUTO_LABEL}
                  >
                    <SelectTrigger id="pedido-tipo" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(TIPO_COMPUTO_LABEL).map(([valor, etiqueta]) => (
                        <SelectItem key={valor} value={valor}>
                          {etiqueta}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}
            <div className="flex flex-col gap-2 sm:col-span-2">
              <Label htmlFor="pedido-nombre">Nombre (opcional)</Label>
              <Input
                id="pedido-nombre"
                placeholder="Para distinguirlo de otro del mismo rubro"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
              />
            </div>
          </div>

          {rubroId && (delComputo.length === 0 || porTraer.length > 0) && (
            <div className="flex flex-col gap-2 rounded-md bg-muted/50 p-3">
              {delComputo.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Este rubro no tiene ítems de {TIPO_COMPUTO_LABEL[tipo].toLowerCase()} en el
                  cómputo. Escribilos a mano.
                </p>
              ) : (
                <>
                  <p className="text-sm">Traer del cómputo, con sus cantidades y unidades:</p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" onClick={() => traer(porTraer)}>
                      <Calculator className="h-3.5 w-3.5" />
                      Todo ({porTraer.length})
                    </Button>
                    {secciones.length > 1 &&
                      secciones.map((s) => {
                        const deSeccion = porTraer.filter((i) => i.seccion === s);
                        return (
                          <Button
                            key={s ?? ""}
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => traer(deSeccion)}
                          >
                            {s} ({deSeccion.length})
                          </Button>
                        );
                      })}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-[1fr_6rem_5rem_1.75rem] gap-2 text-xs text-muted-foreground">
              <span>Ítem</span>
              <span>Cantidad</span>
              <span>Unidad</span>
            </div>
            {filas.map((f, i) => (
              <Fragment key={f.clave}>
                {f.seccion && f.seccion !== filas[i - 1]?.seccion && (
                  <p className="pt-1 text-xs font-semibold uppercase">{f.seccion}</p>
                )}
                <div className="grid grid-cols-[1fr_6rem_5rem_1.75rem] gap-2">
                  <Input
                    aria-label="Ítem"
                    title={f.seccion ?? undefined}
                    value={f.nombre}
                    onChange={(e) => cambiar(f.clave, { nombre: e.target.value })}
                  />
                  <Input
                    aria-label="Cantidad"
                    inputMode="decimal"
                    placeholder="—"
                    className="text-right"
                    value={f.cantidad}
                    onChange={(e) =>
                      cambiar(f.clave, { cantidad: formatMontoWhileTyping(e.target.value) })
                    }
                  />
                  <Input
                    aria-label="Unidad"
                    placeholder="m²"
                    value={f.unidad}
                    onChange={(e) => cambiar(f.clave, { unidad: e.target.value })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Quitar ítem"
                    onClick={() => quitar(f)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </Fragment>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => setFilas((prev) => [...prev, filaVacia(prev.at(-1)?.seccion)])}
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar ítem
            </Button>
          </div>

          {error && <p className="text-sm text-error">{error}</p>}
          <Button type="submit" disabled={pending} className="self-end">
            {pending ? "Guardando..." : "Guardar"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
