import { prisma } from "@/lib/db";
import { FlujoFondosSection } from "@/components/flujo-fondos/flujo-fondos-section";
import {
  movimientoFondoInclude,
  mapMovimientoFondo,
  mapProyectoInversor,
  mapMedioPago,
  mapUnidadProyecto,
} from "@/lib/flujo-fondos";
import { ventaInclude, mapVenta } from "@/lib/ventas";
import { facturaInclude, mapFactura, diaHoyArgentina } from "@/lib/facturas";
import { mapPresupuestoItem } from "@/lib/presupuesto";

/**
 * Trae los datos de Flujo de fondos y arma la sección. Antes estas diez
 * consultas vivían en la página del proyecto, así que la portada —que de todo
 * esto solo muestra el saldo— esperaba a que terminaran todas antes de
 * aparecer. Separadas acá, la página la envuelve en un `<Suspense>` y la
 * portada sale sin esperarlas: la sección termina de llegar por detrás,
 * mientras la persona todavía está mirando las tarjetas. Es el mismo esquema
 * que ya usaban Tareas, Municipal, Documentación y Cómputo.
 *
 * Los datos propios del proyecto (m², honorarios, fecha de obra) los pasa la
 * página, que ya tiene el proyecto cargado.
 */
export async function FlujoFondosSeccionServidor({
  proyectoId,
  proyectoNombre,
  m2Vendibles,
  porcentajeHonorarios,
  fechaInicio,
  duracionMeses,
}: {
  proyectoId: string;
  proyectoNombre: string;
  m2Vendibles: number | null;
  porcentajeHonorarios: number | null;
  /** "AAAA-MM-DD": ver el comentario en la página del proyecto. */
  fechaInicio: string | null;
  duracionMeses: number | null;
}) {
  const [
    rubros,
    proveedores,
    asignaciones,
    movimientos,
    mediosPago,
    unidades,
    ventas,
    presupuesto,
    facturas,
    pedidos,
  ] = await Promise.all([
    prisma.rubro.findMany({
      orderBy: { orden: "asc" },
      include: { subrubros: { orderBy: { orden: "asc" } } },
    }),
    prisma.proveedor.findMany({
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, rubros: { select: { id: true } } },
    }),
    prisma.proyectoInversor.findMany({ where: { proyectoId } }),
    prisma.movimientoFondo.findMany({
      where: { proyectoId },
      include: movimientoFondoInclude,
      orderBy: { fecha: "desc" },
    }),
    prisma.medioPago.findMany({ where: { proyectoId }, orderBy: { nombre: "asc" } }),
    prisma.unidadProyecto.findMany({ where: { proyectoId }, orderBy: { nombre: "asc" } }),
    prisma.venta.findMany({
      where: { proyectoId },
      include: ventaInclude,
      orderBy: { fecha: "desc" },
    }),
    prisma.presupuestoItem.findMany({ where: { proyectoId } }),
    prisma.factura.findMany({
      where: { proyectoId },
      include: facturaInclude,
      orderBy: { fecha: "desc" },
    }),
    // Lo mínimo que necesita el diálogo de factura para ofrecer los pedidos del
    // proveedor elegido. `facturaId` viaja para no ofrecer los que ya están
    // cubiertos por otra factura.
    prisma.pedido.findMany({
      where: { proyectoId },
      select: { id: true, numero: true, proveedorId: true, facturaId: true },
    }),
  ]);

  return (
    <FlujoFondosSection
      proyectoId={proyectoId}
      proyectoNombre={proyectoNombre}
      rubros={rubros}
      proveedores={proveedores.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        rubroIds: p.rubros.map((r) => r.id),
      }))}
      asignaciones={asignaciones.map(mapProyectoInversor)}
      movimientos={movimientos.map(mapMovimientoFondo)}
      mediosPago={mediosPago.map(mapMedioPago)}
      unidades={unidades.map(mapUnidadProyecto)}
      ventas={ventas.map(mapVenta)}
      m2Vendibles={m2Vendibles}
      porcentajeHonorarios={porcentajeHonorarios}
      fechaInicio={fechaInicio}
      duracionMeses={duracionMeses}
      presupuesto={presupuesto.map(mapPresupuestoItem)}
      facturas={facturas.map(mapFactura)}
      pedidos={pedidos}
      // El día se resuelve acá, con el huso de Buenos Aires fijado, y no en el
      // navegador: si cada lado calculara el suyo, la lista de vencimientos se
      // reordenaría sola en la hidratación.
      hoy={diaHoyArgentina()}
    />
  );
}
