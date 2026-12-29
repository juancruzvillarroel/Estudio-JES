"use client";

import { Fragment, useRef, useState, useTransition } from "react";
import { Paperclip, Plus, X } from "lucide-react";
import { toast } from "sonner";

import {
  eliminarPresupuestoProveedor,
  guardarPresupuestoProveedor,
} from "@/actions/presupuestos-proveedor";
import { NuevoProveedorDialog } from "@/components/proveedores/nuevo-proveedor-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Combobox } from "@/components/ui/combobox";
import { DeleteButton } from "@/components/ui/delete-button";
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
import { Textarea } from "@/components/ui/textarea";
import { formatCantidad } from "@/lib/computos";
import { MONEDA_LABELS } from "@/lib/flujo-fondos";
import { formatMontoInicial, formatMontoWhileTyping, parseMontoTexto } from "@/lib/monto-input";
import {
  agruparPorSeccion,
  redondear2,
  redondear6,
  tituloPedido,
  type PedidoPresupuestoOpcion,
  type PresupuestoProveedorOpcion,
} from "@/lib/presupuestos-proveedor";
import { formatMontoMoneda } from "@/lib/utils";

export type ProveedorPresupuesto = { id: string; nombre: string; rubroIds: string[] };

/** El tope que acepta el servidor (ver next.config.ts). */
const MAX_ARCHIVO = 4 * 1024 * 1024;

/**
 * El precio de un renglón. El proveedor puede pasar el unitario o el total, así
 * que se escribe cualquiera de los dos y el otro se calcula.
 *
 * `valor` es el unitario que se guarda. Va aparte del texto porque, si sale de
 * dividir un total, tiene más decimales que los dos que se muestran.
 */
type Precio = { unitario: string; total: string; valor: number };

function precioDesdeUnitario(valor: number, cantidad: number | null, unitario?: string): Precio {
  return {
    unitario: unitario ?? formatMontoInicial(valor),
    total: cantidad ? formatMontoInicial(redondear2(valor * cantidad)) : "",
    valor,
  };
}

type Extra = { clave: string; descripcion: string; monto: string };

type Form = {
  proveedorId: string;
  fecha: string;
  validoHasta: string;
  moneda: "ARS" | "USD";
  tipoCambio: string;
  incluyeIva: boolean;
  iva: string;
  cerrado: boolean;
  totalCerrado: string;
  formaPago: string;
  plazo: string;
  notas: string;
  /** Por id de ítem. */
  precios: Record<string, Precio>;
  extras: Extra[];
};

function valoresIniciales(
  pedido: PedidoPresupuestoOpcion,
  p: PresupuestoProveedorOpcion | undefined,
  hoy: string
): Form {
  return {
    proveedorId: p?.proveedorId ?? "",
    fecha: p?.fecha ?? hoy,
    validoHasta: p?.validoHasta ?? "",
    moneda: p?.moneda ?? "ARS",
    tipoCambio: formatMontoInicial(p?.tipoCambio ?? 0),
    incluyeIva: p?.incluyeIva ?? false,
    iva: String(p?.ivaPorcentaje ?? 21).replace(".", ","),
    cerrado: p?.totalCerrado != null,
    totalCerrado: formatMontoInicial(p?.totalCerrado ?? 0),
    formaPago: p?.formaPago ?? "",
    plazo: p?.plazo ?? "",
    notas: p?.notas ?? "",
    precios: Object.fromEntries(
      Object.entries(p?.precios ?? {}).map(([id, n]) => [
        id,
        precioDesdeUnitario(n, pedido.items.find((i) => i.id === id)?.cantidad ?? null),
      ])
    ),
    extras: (p?.extras ?? []).map((e) => ({
      clave: e.id,
      descripcion: e.descripcion,
      monto: formatMontoInicial(e.monto),
    })),
  };
}

/** Alta y edición de lo que contestó un proveedor, sobre la lista del pedido. */
export function PresupuestoDialog({
  pedido,
  proveedores,
  presupuesto,
  hoy,
  trigger,
}: {
  pedido: PedidoPresupuestoOpcion;
  proveedores: ProveedorPresupuesto[];
  presupuesto?: PresupuestoProveedorOpcion;
  hoy: string;
  trigger: React.ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Form>(() => valoresIniciales(pedido, presupuesto, hoy));
  const [creados, setCreados] = useState<ProveedorPresupuesto[]>([]);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [quitarArchivo, setQuitarArchivo] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const inputArchivo = useRef<HTMLInputElement>(null);

  const set = <K extends keyof Form>(campo: K, valor: Form[K]) =>
    setForm((prev) => ({ ...prev, [campo]: valor }));

  const abrir = (abierto: boolean) => {
    setOpen(abierto);
    if (!abierto) return;
    setForm(valoresIniciales(pedido, presupuesto, hoy));
    setArchivo(null);
    setQuitarArchivo(false);
    setError(undefined);
  };

  // Primero los que trabajan el rubro, pero se ofrecen todos: el que cotiza por
  // primera vez puede no tener el rubro cargado.
  const delRubro = (p: ProveedorPresupuesto) => p.rubroIds.includes(pedido.rubroId);
  const opciones = [...proveedores, ...creados.filter((c) => !proveedores.some((p) => p.id === c.id))]
    .sort((a, b) => Number(delRubro(b)) - Number(delRubro(a)))
    .map((p) => ({ value: p.id, label: p.nombre }));

  const base = form.cerrado
    ? parseMontoTexto(form.totalCerrado)
    : pedido.items.reduce(
        (acc, i) => acc + (form.precios[i.id]?.valor ?? 0) * (i.cantidad ?? 0),
        0
      );
  const total = base + form.extras.reduce((acc, e) => acc + parseMontoTexto(e.monto), 0);

  const cambiarPrecio = (itemId: string, precio: Precio) =>
    set("precios", { ...form.precios, [itemId]: precio });

  const cambiarExtra = (clave: string, cambio: Partial<Extra>) =>
    set(
      "extras",
      form.extras.map((e) => (e.clave === clave ? { ...e, ...cambio } : e))
    );

  const guardar = (e: React.FormEvent) => {
    // Los diálogos anidados (nuevo proveedor) burbujean su submit hasta acá.
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    setError(undefined);
    if (archivo && archivo.size > MAX_ARCHIVO) {
      setError("El archivo supera los 4 MB.");
      return;
    }
    if (form.cerrado && parseMontoTexto(form.totalCerrado) <= 0) {
      setError("Cargá el total cerrado.");
      return;
    }
    startTransition(async () => {
      const r = await guardarPresupuestoProveedor(
        presupuesto?.id ?? null,
        {
          pedidoId: pedido.id,
          proveedorId: form.proveedorId,
          fecha: form.fecha,
          validoHasta: form.validoHasta || null,
          moneda: form.moneda,
          tipoCambio: form.moneda === "USD" ? parseMontoTexto(form.tipoCambio) || null : null,
          incluyeIva: form.incluyeIva,
          ivaPorcentaje: parseMontoTexto(form.iva),
          totalCerrado: form.cerrado ? parseMontoTexto(form.totalCerrado) : null,
          formaPago: form.formaPago,
          plazo: form.plazo,
          notas: form.notas,
          precios: form.cerrado
            ? []
            : pedido.items
                .map((i) => ({
                  itemId: i.id,
                  precioUnitario: form.precios[i.id]?.valor ?? 0,
                }))
                .filter((p) => p.precioUnitario > 0),
          extras: form.extras
            .filter((x) => x.descripcion.trim() || x.monto)
            .map((x) => ({ descripcion: x.descripcion, monto: parseMontoTexto(x.monto) })),
        },
        archivo ?? undefined,
        quitarArchivo
      );
      if (!r.success) {
        setError(r.error);
        return;
      }
      toast.success("Presupuesto guardado.");
      setOpen(false);
    });
  };

  const nombreArchivo =
    archivo?.name ??
    (presupuesto?.archivoUrl && !quitarArchivo
      ? (presupuesto.archivoNombre ?? "Archivo adjunto")
      : null);

  return (
    <Dialog open={open} onOpenChange={abrir}>
      <DialogTrigger render={trigger} />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{presupuesto ? "Editar presupuesto" : "Cargar presupuesto"}</DialogTitle>
          <DialogDescription>{tituloPedido(pedido)}</DialogDescription>
        </DialogHeader>
        <form onSubmit={guardar} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="flex flex-col gap-2 sm:col-span-2">
              <Label htmlFor="presu-proveedor">Proveedor</Label>
              <div className="flex gap-2">
                <div className="min-w-0 flex-1">
                  <Combobox
                    id="presu-proveedor"
                    value={form.proveedorId}
                    onValueChange={(v) => set("proveedorId", v)}
                    items={opciones}
                    placeholder="Buscá un proveedor"
                  />
                </div>
                <NuevoProveedorDialog
                  rubroId={pedido.rubroId}
                  onCreated={(p) => {
                    setCreados((prev) => [
                      ...prev,
                      { id: p.id, nombre: p.nombre, rubroIds: [pedido.rubroId] },
                    ]);
                    set("proveedorId", p.id);
                  }}
                  trigger={
                    <Button type="button" variant="outline" size="icon" aria-label="Nuevo proveedor">
                      <Plus className="h-4 w-4" />
                    </Button>
                  }
                />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="presu-fecha">Fecha</Label>
              <Input
                id="presu-fecha"
                type="date"
                value={form.fecha}
                onChange={(e) => set("fecha", e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="presu-valido">Válido hasta</Label>
              <Input
                id="presu-valido"
                type="date"
                value={form.validoHasta}
                onChange={(e) => set("validoHasta", e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="presu-moneda">Moneda</Label>
              <Select
                value={form.moneda}
                onValueChange={(v) => set("moneda", v as "ARS" | "USD")}
                items={MONEDA_LABELS}
              >
                <SelectTrigger id="presu-moneda" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(MONEDA_LABELS).map(([valor, etiqueta]) => (
                    <SelectItem key={valor} value={valor}>
                      {etiqueta}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {form.moneda === "USD" && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="presu-tc">Pesos por dólar</Label>
                <Input
                  id="presu-tc"
                  inputMode="decimal"
                  value={form.tipoCambio}
                  onChange={(e) => set("tipoCambio", formatMontoWhileTyping(e.target.value))}
                />
              </div>
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor="presu-iva">IVA (%)</Label>
              <Input
                id="presu-iva"
                inputMode="decimal"
                value={form.iva}
                onChange={(e) => set("iva", formatMontoWhileTyping(e.target.value))}
              />
            </div>
            <label className="flex items-center gap-2 text-sm sm:mt-6">
              <Checkbox
                checked={form.incluyeIva}
                onCheckedChange={(v) => set("incluyeIva", v === true)}
              />
              Los precios ya incluyen IVA
            </label>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={form.cerrado} onCheckedChange={(v) => set("cerrado", v === true)} />
            Pasó un solo precio por todo, sin detalle
          </label>

          {form.cerrado ? (
            <div className="flex flex-col gap-2 sm:w-60">
              <Label htmlFor="presu-cerrado">Total cerrado</Label>
              <Input
                id="presu-cerrado"
                inputMode="decimal"
                value={form.totalCerrado}
                onChange={(e) => set("totalCerrado", formatMontoWhileTyping(e.target.value))}
              />
            </div>
          ) : (
            <div className="rounded-md border">
              <p className="border-b px-3 py-1.5 text-xs text-muted-foreground">
                Cargá el precio unitario o el total de cada ítem: el otro se calcula solo.
              </p>
              <div className="grid grid-cols-2 gap-x-3 border-b bg-muted/50 px-3 py-1.5 text-xs text-muted-foreground sm:grid-cols-[1fr_6rem_8rem_9rem]">
                <span className="hidden sm:inline">Ítem</span>
                <span className="hidden text-right sm:inline">Cantidad</span>
                <span className="text-right">Precio unitario</span>
                <span className="text-right">Precio total</span>
              </div>
              {agruparPorSeccion(pedido.items).map((grupo) => (
                <Fragment key={grupo.seccion ?? ""}>
                  {grupo.seccion && (
                    <p className="px-3 pt-2 text-xs font-semibold uppercase">{grupo.seccion}</p>
                  )}
                  {grupo.items.map((item) => (
                    <div
                      key={item.id}
                      className="grid grid-cols-2 items-center gap-x-3 gap-y-1 px-3 py-1.5 sm:grid-cols-[1fr_6rem_8rem_9rem] sm:py-1"
                    >
                      <span className="min-w-0">
                        {item.nombre}
                        {item.modelo && (
                          <span className="block text-xs text-muted-foreground">{item.modelo}</span>
                        )}
                      </span>
                      <span className="text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                        {item.cantidad === null ? "—" : formatCantidad(item.cantidad)} {item.unidad}
                      </span>
                      <Input
                        aria-label={`Precio unitario de ${item.nombre}`}
                        inputMode="decimal"
                        placeholder="no cotizó"
                        className="text-right"
                        value={form.precios[item.id]?.unitario ?? ""}
                        onChange={(e) => {
                          const texto = formatMontoWhileTyping(e.target.value);
                          cambiarPrecio(
                            item.id,
                            precioDesdeUnitario(parseMontoTexto(texto), item.cantidad, texto)
                          );
                        }}
                      />
                      <Input
                        aria-label={`Precio total de ${item.nombre}`}
                        inputMode="decimal"
                        // Sin cantidad no hay por qué dividir: sólo vale el unitario.
                        disabled={!item.cantidad}
                        placeholder={item.cantidad ? "" : "sin cantidad"}
                        className="text-right"
                        value={form.precios[item.id]?.total ?? ""}
                        onChange={(e) => {
                          const texto = formatMontoWhileTyping(e.target.value);
                          const valor = redondear6(parseMontoTexto(texto) / (item.cantidad || 1));
                          cambiarPrecio(item.id, {
                            unitario: formatMontoInicial(valor),
                            total: texto,
                            valor,
                          });
                        }}
                      />
                    </div>
                  ))}
                </Fragment>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-2">
            {form.extras.map((x) => (
              <div key={x.clave} className="grid grid-cols-[1fr_8rem_1.75rem] gap-2">
                <Input
                  aria-label="Descripción del adicional"
                  placeholder="Flete, descarga…"
                  value={x.descripcion}
                  onChange={(e) => cambiarExtra(x.clave, { descripcion: e.target.value })}
                />
                <Input
                  aria-label="Monto del adicional"
                  inputMode="decimal"
                  className="text-right"
                  value={x.monto}
                  onChange={(e) =>
                    cambiarExtra(x.clave, { monto: formatMontoWhileTyping(e.target.value) })
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Quitar adicional"
                  onClick={() =>
                    set(
                      "extras",
                      form.extras.filter((e) => e.clave !== x.clave)
                    )
                  }
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() =>
                set("extras", [
                  ...form.extras,
                  { clave: crypto.randomUUID(), descripcion: "", monto: "" },
                ])
              }
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar adicional
            </Button>
          </div>

          <p className="text-right font-semibold tabular-nums">
            Total {form.incluyeIva ? "con IVA" : "sin IVA"}: {formatMontoMoneda(total, form.moneda)}
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="presu-pago">Forma de pago</Label>
              <Input
                id="presu-pago"
                placeholder="50% anticipo, saldo a 30 días"
                value={form.formaPago}
                onChange={(e) => set("formaPago", e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="presu-plazo">Plazo de entrega</Label>
              <Input
                id="presu-plazo"
                value={form.plazo}
                onChange={(e) => set("plazo", e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2 sm:col-span-2">
              <Label htmlFor="presu-notas">Notas</Label>
              <Textarea
                id="presu-notas"
                rows={2}
                value={form.notas}
                onChange={(e) => set("notas", e.target.value)}
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => inputArchivo.current?.click()}
            >
              <Paperclip className="h-3.5 w-3.5" />
              {nombreArchivo ? "Cambiar archivo" : "Adjuntar el original"}
            </Button>
            <input
              ref={inputArchivo}
              type="file"
              accept="application/pdf,image/*,.xlsx,.xls,.doc,.docx"
              className="hidden"
              onChange={(e) => {
                const elegido = e.target.files?.[0];
                if (elegido) setArchivo(elegido);
                // Se vacía para poder volver a elegir el mismo si se lo quita.
                e.target.value = "";
              }}
            />
            {nombreArchivo && (
              <>
                <span className="min-w-0 truncate text-sm">{nombreArchivo}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Quitar archivo"
                  onClick={() => (archivo ? setArchivo(null) : setQuitarArchivo(true))}
                >
                  <X className="h-4 w-4" />
                </Button>
              </>
            )}
          </div>

          {error && <p className="text-sm text-error">{error}</p>}
          <div className="flex items-center justify-between gap-2">
            {presupuesto ? (
              <DeleteButton
                action={async () => {
                  const r = await eliminarPresupuestoProveedor(presupuesto.id);
                  return r.success ? { success: true } : { error: r.error };
                }}
                confirmMessage={`¿Eliminar el presupuesto de ${presupuesto.proveedorNombre}? No se puede deshacer.`}
                onDeleted={() => setOpen(false)}
              />
            ) : (
              <span />
            )}
            <Button type="submit" disabled={pending}>
              {pending ? "Guardando..." : "Guardar"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
