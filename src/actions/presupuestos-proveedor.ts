"use server";

import { put } from "@vercel/blob";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSeccion } from "@/lib/dal";
import {
  PedidoPresupuestoSchema,
  PresupuestoProveedorSchema,
  type PedidoPresupuestoInput,
  type PresupuestoProveedorInput,
} from "@/lib/validations/presupuesto-proveedor";

/**
 * Pedidos de cotización y los presupuestos que contestan los proveedores.
 * Usan el permiso del cómputo ("proyectos"), porque son su continuación.
 */

export type ResultadoPresupuesto =
  /** `id`: el del pedido recién creado, para abrirlo en pantalla. */
  { success: true; id?: string } | { success: false; error: string };

const fallo = (error: string): ResultadoPresupuesto => ({ success: false, error });

/** Fecha de calendario al mediodía UTC, la convención del sistema. */
const aFecha = (dia: string) => new Date(`${dia}T12:00:00.000Z`);

const MAX_ARCHIVO_BYTES = 4 * 1024 * 1024;

function registrarError(contexto: string, error: unknown, mensaje: string) {
  console.error(contexto, error);
  return fallo(mensaje);
}

/**
 * Los ítems del cómputo que de verdad son de esta obra. Los ids llegan del
 * navegador: un ítem ajeno o ya borrado se guarda sin vínculo.
 */
async function vinculosValidos(proyectoId: string, ids: (string | null | undefined)[]) {
  const buscados = ids.filter((id): id is string => !!id);
  if (buscados.length === 0) return new Set<string>();
  const items = await prisma.computoItem.findMany({
    where: { proyectoId, id: { in: buscados } },
    select: { id: true },
  });
  return new Set(items.map((i) => i.id));
}

/**
 * Deja guardado lo que se exportó desde "Presupuestar".
 *
 * Si ya hay un pedido con exactamente la misma lista no crea otro: exportar el
 * PDF y después el Excel, o volver a sacarlo para un segundo proveedor, es el
 * mismo pedido, y dos copias partirían la comparativa en dos.
 */
export async function registrarPedidoDesdeComputo(
  input: PedidoPresupuestoInput
): Promise<ResultadoPresupuesto> {
  await requireSeccion("proyectos");
  const datos = PedidoPresupuestoSchema.safeParse(input);
  if (!datos.success) return fallo(datos.error.issues[0]?.message ?? "Datos inválidos.");
  const { proyectoId, rubroId, tipo, items } = datos.data;

  const huella = (
    lista: {
      seccion: string | null;
      nombre: string;
      modelo: string | null;
      cantidad: unknown;
      unidad: string;
    }[]
  ) =>
    JSON.stringify(
      lista.map((i) => [
        i.seccion,
        i.nombre,
        i.modelo,
        i.cantidad === null ? null : Number(i.cantidad).toFixed(2),
        i.unidad,
      ])
    );

  try {
    const existentes = await prisma.pedidoPresupuesto.findMany({
      where: { proyectoId, rubroId, tipo },
      select: { items: { orderBy: { orden: "asc" } } },
    });
    const nueva = huella(items);
    if (existentes.some((p) => huella(p.items) === nueva)) return { success: true };
  } catch (e) {
    return registrarError("registrarPedidoDesdeComputo", e, "No se pudo guardar el pedido.");
  }
  return guardarPedidoPresupuesto(null, input);
}

/** Alta (id null) o edición de un pedido. La obra, el rubro y el lado no cambian al editar. */
export async function guardarPedidoPresupuesto(
  id: string | null,
  input: PedidoPresupuestoInput
): Promise<ResultadoPresupuesto> {
  await requireSeccion("proyectos");
  const datos = PedidoPresupuestoSchema.safeParse(input);
  if (!datos.success) return fallo(datos.error.issues[0]?.message ?? "Datos inválidos.");
  const { proyectoId, rubroId, tipo, nombre, items } = datos.data;

  try {
    const vinculos = await vinculosValidos(
      proyectoId,
      items.map((i) => i.computoItemId)
    );
    const fila = (item: (typeof items)[number], orden: number) => ({
      computoItemId:
        item.computoItemId && vinculos.has(item.computoItemId) ? item.computoItemId : null,
      seccion: item.seccion,
      nombre: item.nombre,
      modelo: item.modelo,
      cantidad: item.cantidad,
      unidad: item.unidad,
      orden,
    });

    let creado: string | undefined;
    if (id === null) {
      const nuevo = await prisma.pedidoPresupuesto.create({
        data: { proyectoId, rubroId, tipo, nombre, items: { create: items.map(fila) } },
        select: { id: true },
      });
      creado = nuevo.id;
    } else {
      const actual = await prisma.pedidoPresupuesto.findFirst({
        where: { id, proyectoId },
        select: { items: { select: { id: true } } },
      });
      if (!actual) return fallo("El pedido ya no existe.");
      const propios = new Set(actual.items.map((i) => i.id));
      const siguen = items.flatMap((i) => (i.id && propios.has(i.id) ? [i.id] : []));
      // Los renglones que siguen se actualizan en su lugar y no se recrean:
      // borrarlos se llevaría los precios ya cargados.
      await prisma.$transaction([
        prisma.pedidoPresupuestoItem.deleteMany({
          where: { pedidoId: id, id: { notIn: siguen } },
        }),
        ...items.map((item, orden) =>
          item.id && propios.has(item.id)
            ? prisma.pedidoPresupuestoItem.update({
                where: { id: item.id },
                data: fila(item, orden),
              })
            : prisma.pedidoPresupuestoItem.create({ data: { pedidoId: id, ...fila(item, orden) } })
        ),
        prisma.pedidoPresupuesto.update({ where: { id }, data: { nombre } }),
      ]);
    }
    revalidatePath(`/proyectos/${proyectoId}`);
    return { success: true, id: creado };
  } catch (e) {
    return registrarError("guardarPedidoPresupuesto", e, "No se pudo guardar el pedido.");
  }
}

export async function eliminarPedidoPresupuesto(id: string): Promise<ResultadoPresupuesto> {
  await requireSeccion("proyectos");
  try {
    const { proyectoId } = await prisma.pedidoPresupuesto.delete({ where: { id } });
    revalidatePath(`/proyectos/${proyectoId}`);
    return { success: true };
  } catch (e) {
    return registrarError("eliminarPedidoPresupuesto", e, "No se pudo eliminar el pedido.");
  }
}

/** Alta (id null) o edición de lo que contestó un proveedor. */
export async function guardarPresupuestoProveedor(
  id: string | null,
  input: PresupuestoProveedorInput,
  archivo?: File,
  quitarArchivo?: boolean
): Promise<ResultadoPresupuesto> {
  await requireSeccion("proyectos");
  const datos = PresupuestoProveedorSchema.safeParse(input);
  if (!datos.success) return fallo(datos.error.issues[0]?.message ?? "Datos inválidos.");
  const { pedidoId, precios, extras, fecha, validoHasta, moneda, tipoCambio, ...resto } =
    datos.data;
  if (archivo && archivo.size > MAX_ARCHIVO_BYTES) return fallo("El archivo supera los 4 MB.");

  try {
    const pedido = await prisma.pedidoPresupuesto.findUnique({
      where: { id: pedidoId },
      select: { proyectoId: true, items: { select: { id: true } } },
    });
    if (!pedido) return fallo("El pedido ya no existe.");
    if (id !== null) {
      const existe = await prisma.presupuestoProveedor.count({ where: { id, pedidoId } });
      if (!existe) return fallo("El presupuesto ya no existe.");
    }
    const itemsDelPedido = new Set(pedido.items.map((i) => i.id));
    if (precios.some((p) => !itemsDelPedido.has(p.itemId))) {
      return fallo("El pedido cambió mientras cargabas los precios. Cerrá y volvé a abrir.");
    }

    const subido =
      archivo && archivo.size > 0
        ? await put(`presupuestos/${crypto.randomUUID()}-${archivo.name}`, archivo, {
            access: "public",
          })
        : null;

    const data = {
      ...resto,
      fecha: aFecha(fecha),
      validoHasta: validoHasta ? aFecha(validoHasta) : null,
      moneda,
      // En uno en pesos el tipo de cambio no se usa: guardarlo confundiría.
      tipoCambio: moneda === "USD" ? tipoCambio : null,
      // Subir uno nuevo gana sobre "quitar": lo que se quiso es reemplazarlo.
      ...(subido
        ? { archivoUrl: subido.url, archivoNombre: archivo!.name }
        : quitarArchivo
          ? { archivoUrl: null, archivoNombre: null }
          : {}),
    };
    const detalle = {
      precios: { create: precios },
      extras: { create: extras.map((e, orden) => ({ ...e, orden })) },
    };

    if (id === null) {
      await prisma.presupuestoProveedor.create({ data: { ...data, pedidoId, ...detalle } });
    } else {
      // Los precios se reemplazan enteros: nada más apunta a esas filas.
      await prisma.$transaction([
        prisma.presupuestoProveedorPrecio.deleteMany({ where: { presupuestoId: id } }),
        prisma.presupuestoProveedorExtra.deleteMany({ where: { presupuestoId: id } }),
        prisma.presupuestoProveedor.update({ where: { id }, data: { ...data, ...detalle } }),
      ]);
    }
    revalidatePath(`/proyectos/${pedido.proyectoId}`);
    return { success: true };
  } catch (e) {
    return registrarError("guardarPresupuestoProveedor", e, "No se pudo guardar el presupuesto.");
  }
}

export async function eliminarPresupuestoProveedor(id: string): Promise<ResultadoPresupuesto> {
  await requireSeccion("proyectos");
  try {
    const { pedido } = await prisma.presupuestoProveedor.delete({
      where: { id },
      select: { pedido: { select: { proyectoId: true } } },
    });
    revalidatePath(`/proyectos/${pedido.proyectoId}`);
    return { success: true };
  } catch (e) {
    return registrarError("eliminarPresupuestoProveedor", e, "No se pudo eliminar el presupuesto.");
  }
}

/** Marca el presupuesto elegido de un pedido; con null, vuelve a quedar sin decidir. */
export async function elegirPresupuestoProveedor(
  pedidoId: string,
  presupuestoId: string | null
): Promise<ResultadoPresupuesto> {
  await requireSeccion("proyectos");
  try {
    if (presupuestoId !== null) {
      const existe = await prisma.presupuestoProveedor.count({
        where: { id: presupuestoId, pedidoId },
      });
      if (!existe) return fallo("El presupuesto ya no existe.");
    }
    const { proyectoId } = await prisma.pedidoPresupuesto.update({
      where: { id: pedidoId },
      data: { elegidoId: presupuestoId },
    });
    revalidatePath(`/proyectos/${proyectoId}`);
    return { success: true };
  } catch (e) {
    return registrarError("elegirPresupuestoProveedor", e, "No se pudo marcar el elegido.");
  }
}
