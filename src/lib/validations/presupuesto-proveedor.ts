import * as z from "zod";

const texto = (max: number) => z.string().trim().max(max, "El texto es demasiado largo.");
const opcional = (max: number) =>
  texto(max)
    .nullish()
    .transform((t) => t || null);
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha no es válida.");
/** El tope de las columnas Decimal(14, 2). */
const importe = z.number().max(999_999_999_999, "El número es demasiado grande.");

export const ItemPedidoSchema = z.object({
  /** El id de un renglón ya guardado. Sin id, es nuevo. */
  id: z.string().optional(),
  computoItemId: z.string().nullish(),
  seccion: opcional(200),
  nombre: texto(300).min(1, "Hay un ítem sin nombre."),
  modelo: opcional(300),
  cantidad: importe.nonnegative("La cantidad no puede ser negativa.").nullable(),
  unidad: texto(40).min(1, "Hay un ítem sin unidad."),
});

export const PedidoPresupuestoSchema = z.object({
  proyectoId: z.string().min(1),
  rubroId: z.string().min(1, "Elegí un rubro."),
  tipo: z.enum(["MATERIALES", "MANO_DE_OBRA"]),
  nombre: opcional(120),
  items: z.array(ItemPedidoSchema).min(1, "Agregá al menos un ítem.").max(500),
});
export type PedidoPresupuestoInput = z.input<typeof PedidoPresupuestoSchema>;

export const PresupuestoProveedorSchema = z
  .object({
    pedidoId: z.string().min(1),
    proveedorId: z.string().min(1, "Elegí un proveedor."),
    fecha: dia,
    validoHasta: dia.nullable(),
    moneda: z.enum(["ARS", "USD"]),
    tipoCambio: z.number().positive().max(999_999).nullable(),
    incluyeIva: z.boolean(),
    ivaPorcentaje: z.number().min(0).max(100, "El IVA no puede pasar de 100%."),
    totalCerrado: importe.positive("El total tiene que ser mayor a cero.").nullable(),
    formaPago: opcional(300),
    plazo: opcional(300),
    notas: opcional(2000),
    precios: z.array(z.object({ itemId: z.string(), precioUnitario: importe.positive() })).max(500),
    extras: z
      .array(
        z.object({
          descripcion: texto(200).min(1, "Hay un adicional sin descripción."),
          monto: importe.positive("Hay un adicional sin monto."),
        })
      )
      .max(50),
  })
  .refine((d) => d.moneda !== "USD" || d.tipoCambio !== null, {
    message: "Cargá el tipo de cambio para poder compararlo con los que están en pesos.",
  })
  .refine((d) => d.totalCerrado !== null || d.precios.length > 0, {
    message: "Cargá al menos un precio, o el total cerrado.",
  });
export type PresupuestoProveedorInput = z.input<typeof PresupuestoProveedorSchema>;
