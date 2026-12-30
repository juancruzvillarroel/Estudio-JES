import type { Prisma } from "@/generated/prisma/client";
import type { TipoComputo } from "@/lib/computos";

/**
 * Los presupuestos que pasan los proveedores y su comparativa.
 *
 * Un PEDIDO es la lista que se manda a cotizar; de él cuelgan los PRESUPUESTOS,
 * uno por proveedor (o más, si mandó una versión nueva). Como todos contestan
 * la misma lista, se comparan renglón por renglón.
 *
 * No confundir con src/lib/presupuesto.ts, que es lo que se planea gastar en la
 * obra (Flujo de fondos).
 *
 * Dos reglas hacen que la comparación sea justa:
 *
 *   - Todo se lleva a la misma base antes de comparar: la misma moneda y todos
 *     con IVA o todos sin IVA. Un precio "+ IVA" contra uno final no dice nada.
 *   - Al que no cotizó todo se lo marca incompleto y no compite por el mejor
 *     total: sería el más barato justamente por lo que le falta.
 */

type Moneda = "ARS" | "USD";

export const pedidoPresupuestoInclude = {
  rubro: { select: { id: true, nombre: true } },
  items: { orderBy: { orden: "asc" } },
  presupuestos: {
    orderBy: { createdAt: "asc" },
    include: {
      proveedor: { select: { id: true, nombre: true } },
      precios: true,
      extras: { orderBy: { orden: "asc" } },
    },
  },
} satisfies Prisma.PedidoPresupuestoInclude;

type PedidoConInclude = Prisma.PedidoPresupuestoGetPayload<{
  include: typeof pedidoPresupuestoInclude;
}>;

export type ItemPedidoPresupuesto = {
  id: string;
  computoItemId: string | null;
  seccion: string | null;
  nombre: string;
  modelo: string | null;
  /** Null = se pidió sin cantidad: se compara el unitario, pero no suma. */
  cantidad: number | null;
  unidad: string;
};

export type PresupuestoProveedorOpcion = {
  id: string;
  proveedorId: string;
  proveedorNombre: string;
  /** "AAAA-MM-DD". */
  fecha: string;
  validoHasta: string | null;
  moneda: Moneda;
  /** Pesos por dólar. */
  tipoCambio: number | null;
  incluyeIva: boolean;
  ivaPorcentaje: number;
  /** Un solo precio por todo, sin detalle por ítem. */
  totalCerrado: number | null;
  formaPago: string | null;
  plazo: string | null;
  notas: string | null;
  archivoUrl: string | null;
  archivoNombre: string | null;
  /** Precio unitario por id de ítem. El que no está, no se cotizó. */
  precios: Record<string, number>;
  extras: { id: string; descripcion: string; monto: number }[];
};

export type PedidoPresupuestoOpcion = {
  id: string;
  rubroId: string;
  rubroNombre: string;
  tipo: TipoComputo;
  nombre: string | null;
  creadoEl: string;
  elegidoId: string | null;
  items: ItemPedidoPresupuesto[];
  presupuestos: PresupuestoProveedorOpcion[];
};

export function mapPedidoPresupuesto(p: PedidoConInclude): PedidoPresupuestoOpcion {
  return {
    id: p.id,
    rubroId: p.rubroId,
    rubroNombre: p.rubro.nombre,
    tipo: p.tipo,
    nombre: p.nombre,
    creadoEl: p.createdAt.toISOString(),
    elegidoId: p.elegidoId,
    items: p.items.map((i) => ({
      id: i.id,
      computoItemId: i.computoItemId,
      seccion: i.seccion,
      nombre: i.nombre,
      modelo: i.modelo,
      cantidad: i.cantidad === null ? null : Number(i.cantidad),
      unidad: i.unidad,
    })),
    presupuestos: p.presupuestos.map((q) => ({
      id: q.id,
      proveedorId: q.proveedorId,
      proveedorNombre: q.proveedor.nombre,
      fecha: q.fecha.toISOString().slice(0, 10),
      validoHasta: q.validoHasta?.toISOString().slice(0, 10) ?? null,
      moneda: q.moneda,
      tipoCambio: q.tipoCambio === null ? null : Number(q.tipoCambio),
      incluyeIva: q.incluyeIva,
      ivaPorcentaje: Number(q.ivaPorcentaje),
      totalCerrado: q.totalCerrado === null ? null : Number(q.totalCerrado),
      formaPago: q.formaPago,
      plazo: q.plazo,
      notas: q.notas,
      archivoUrl: q.archivoUrl,
      archivoNombre: q.archivoNombre,
      precios: Object.fromEntries(q.precios.map((x) => [x.itemId, Number(x.precioUnitario)])),
      extras: q.extras.map((e) => ({
        id: e.id,
        descripcion: e.descripcion,
        monto: Number(e.monto),
      })),
    })),
  };
}

/** Un renglón del cómputo, listo para copiarse a un pedido. */
export type ItemDeComputo = Omit<ItemPedidoPresupuesto, "id">;

/** Lo que hay computado en la obra, por `claveComputo`, en el orden de la grilla. */
export type ComputoDisponible = Record<string, ItemDeComputo[]>;

export const claveComputo = (rubroId: string, tipo: TipoComputo) => `${rubroId}:${tipo}`;

/** Las cantidades viajan con dos decimales, como se muestran y se guardan. */
export const redondear2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * El unitario que sale de dividir un total, con decimales de sobra para que la
 * suma en pantalla no se corra. La base lo guarda con dos: al reabrirlo, el
 * total puede diferir en centavos del que se escribió.
 */
export const redondear6 = (n: number) => Math.round(n * 1e6) / 1e6;

export type ColumnaComparativa = {
  presupuesto: PresupuestoProveedorOpcion;
  /** Precio unitario de cada ítem, ya en la base común. */
  unitarios: Record<string, number>;
  /**
   * El total de cada ítem con cantidad, en la base común. No sale de
   * `unitarios`: multiplicar un unitario ya redondeado lo separaría del papel.
   */
  totales: Record<string, number>;
  /** Lo que agregó por su cuenta (flete), en la base común. */
  extras: number;
  total: number;
  /** Cuántos ítems con cantidad quedaron sin precio. */
  faltan: number;
};

export type Comparativa = {
  moneda: Moneda;
  conIva: boolean;
  columnas: ColumnaComparativa[];
  /** El menor unitario de cada ítem. Sólo si hay al menos dos precios distintos. */
  mejorUnitario: Record<string, number>;
  /** El menor total entre los completos. Null si no hay dos para comparar. */
  mejorTotal: number | null;
};

/** El menor de una lista. Null si no hay con qué compararlo o si son todos iguales. */
function menorDe(valores: number[]) {
  const menor = Math.min(...valores);
  return valores.some((v) => v > menor) ? menor : null;
}

/**
 * Cuánto más caro es un precio que el mejor, como fracción (0,12 = 12% más).
 * Null si es el mejor o si no hay con qué compararlo.
 */
export function masCaro(valor: number, mejor: number | null | undefined) {
  return mejor && valor > mejor ? valor / mejor - 1 : null;
}

/** "+12,5%". Lo que redondearía a cero se aclara, porque no es el mismo precio. */
export function formatMasCaro(fraccion: number) {
  if (fraccion < 0.0005) return "+ menos de 0,1%";
  return `+${(fraccion * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 })}%`;
}

/** Al que le faltan ítems no se le calcula: su total es más bajo por lo que no cotizó. */
export const totalMasCaro = (columna: ColumnaComparativa, mejorTotal: number | null) =>
  columna.faltan === 0 ? masCaro(columna.total, mejorTotal) : null;

/** Si hay algún porcentaje para mostrar, y entonces hace falta explicar qué es. */
export const hayDiferencias = (c: Comparativa) =>
  c.mejorTotal !== null || Object.keys(c.mejorUnitario).length > 0;

export function comparar(pedido: PedidoPresupuestoOpcion, conIva: boolean): Comparativa {
  // En dólares sólo si TODOS cotizaron en dólares: así no se convierte nada que
  // no haga falta. Apenas hay uno en pesos, se lee todo en pesos.
  const moneda: Moneda =
    pedido.presupuestos.length > 0 && pedido.presupuestos.every((p) => p.moneda === "USD")
      ? "USD"
      : "ARS";

  const columnas = pedido.presupuestos.map((presupuesto): ColumnaComparativa => {
    const iva = 1 + presupuesto.ivaPorcentaje / 100;
    const factorIva = presupuesto.incluyeIva === conIva ? 1 : conIva ? iva : 1 / iva;
    // Los que están en dólares tienen siempre tipo de cambio (lo exige la carga).
    const factorMoneda = presupuesto.moneda === moneda ? 1 : (presupuesto.tipoCambio ?? 1);
    const aBase = (n: number) => redondear2(n * factorIva * factorMoneda);

    const cerrado = presupuesto.totalCerrado;
    const unitarios: Record<string, number> = {};
    const totales: Record<string, number> = {};
    // El total se suma en la moneda original y se convierte una sola vez: sumar
    // renglones ya redondeados lo separaría del que dice el papel.
    let suma = cerrado ?? 0;
    let faltan = 0;
    if (cerrado === null) {
      for (const item of pedido.items) {
        const precio = presupuesto.precios[item.id];
        if (precio === undefined) {
          if (item.cantidad) faltan++;
          continue;
        }
        unitarios[item.id] = aBase(precio);
        if (item.cantidad !== null) totales[item.id] = aBase(precio * item.cantidad);
        suma += precio * (item.cantidad ?? 0);
      }
    }
    const extras = presupuesto.extras.reduce((acc, e) => acc + e.monto, 0);
    return {
      presupuesto,
      unitarios,
      totales,
      extras: aBase(extras),
      total: aBase(suma + extras),
      faltan,
    };
  });

  const mejorUnitario: Record<string, number> = {};
  for (const item of pedido.items) {
    const menor = menorDe(
      columnas.map((c) => c.unitarios[item.id]).filter((n) => n !== undefined)
    );
    if (menor !== null) mejorUnitario[item.id] = menor;
  }

  return {
    moneda,
    conIva,
    columnas,
    mejorUnitario,
    mejorTotal: menorDe(columnas.filter((c) => c.faltan === 0).map((c) => c.total)),
  };
}

/** Los ítems agrupados por sección, respetando el orden del pedido. */
export function agruparPorSeccion(items: ItemPedidoPresupuesto[]) {
  const grupos: { seccion: string | null; items: ItemPedidoPresupuesto[] }[] = [];
  for (const item of items) {
    const grupo = grupos.find((g) => g.seccion === item.seccion);
    if (grupo) grupo.items.push(item);
    else grupos.push({ seccion: item.seccion, items: [item] });
  }
  return grupos;
}

/** Cómo se nombra un pedido en pantalla y en los archivos. */
export function tituloPedido(p: { rubroNombre: string; tipo: TipoComputo; nombre: string | null }) {
  const base = `${p.rubroNombre} · ${p.tipo === "MATERIALES" ? "Materiales" : "Mano de obra"}`;
  return p.nombre ? `${base} · ${p.nombre}` : base;
}
