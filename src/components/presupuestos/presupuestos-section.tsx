import { renglonesDeSeccion } from "@/components/computos/informe-presupuesto";
import { PresupuestosBoard } from "@/components/presupuestos/presupuestos-board";
import { calcularTotales, incluirMediciones, mapItem, type ItemOpcion } from "@/lib/computos";
import { prisma } from "@/lib/db";
import { diaHoyArgentina } from "@/lib/facturas";
import {
  claveComputo,
  mapPedidoPresupuesto,
  pedidoPresupuestoInclude,
  redondear2,
  type ComputoDisponible,
} from "@/lib/presupuestos-proveedor";

/** Los presupuestos de proveedores de una obra, dentro de su portada. */
export async function PresupuestosSection({
  proyectoId,
  proyectoNombre,
}: {
  proyectoId: string;
  proyectoNombre: string;
}) {
  const [pedidos, rubros, proveedores, itemsRaw] = await Promise.all([
    prisma.pedidoPresupuesto.findMany({
      where: { proyectoId },
      include: pedidoPresupuestoInclude,
      orderBy: [{ rubro: { orden: "asc" } }, { createdAt: "desc" }],
    }),
    prisma.rubro.findMany({ orderBy: { orden: "asc" }, select: { id: true, nombre: true } }),
    prisma.proveedor.findMany({
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, rubros: { select: { id: true } } },
    }),
    // El cómputo de hoy: para armar un pedido con él, y para avisar si cambió
    // desde que se pidió precio.
    prisma.computoItem.findMany({
      where: { proyectoId, seccion: { esComputos2: true } },
      include: { ...incluirMediciones, seccion: true },
      orderBy: [{ seccion: { orden: "asc" } }, { orden: "asc" }],
    }),
  ]);

  const items = itemsRaw.map(mapItem);
  const totales = calcularTotales(items);
  const secciones = new Map<
    string,
    { nombre: string; clave: string; items: ItemOpcion[] }
  >();
  itemsRaw.forEach(({ seccion }, i) => {
    if (!seccion) return;
    const grupo = secciones.get(seccion.id) ?? {
      nombre: seccion.nombre,
      clave: claveComputo(seccion.rubroId, seccion.tipo),
      items: [],
    };
    grupo.items.push(items[i]);
    secciones.set(seccion.id, grupo);
  });

  const computo: ComputoDisponible = {};
  const cantidadesHoy: Record<string, { cantidad: number | null; unidad: string }> = {};
  // Se usa la misma cuenta que Presupuestar, y por sección entera como ahí: de
  // ella dependen la unidad (los muros van en m²) y los materiales de las placas.
  for (const seccion of secciones.values()) {
    for (const r of renglonesDeSeccion(seccion, totales)) {
      const cantidad = r.cantidad === null ? null : redondear2(r.cantidad);
      (computo[seccion.clave] ??= []).push({
        computoItemId: r.itemId,
        seccion: seccion.nombre,
        nombre: r.nombre,
        modelo: r.modelo,
        cantidad,
        unidad: r.unidad,
      });
      if (r.itemId) cantidadesHoy[r.itemId] = { cantidad, unidad: r.unidad };
    }
  }

  return (
    <PresupuestosBoard
      proyectoId={proyectoId}
      proyectoNombre={proyectoNombre}
      pedidos={pedidos.map(mapPedidoPresupuesto)}
      rubros={rubros}
      proveedores={proveedores.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        rubroIds: p.rubros.map((r) => r.id),
      }))}
      cantidadesHoy={cantidadesHoy}
      computo={computo}
      hoy={diaHoyArgentina()}
    />
  );
}
