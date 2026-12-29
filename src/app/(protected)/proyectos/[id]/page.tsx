import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSeccion } from "@/lib/dal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Accordion, AccordionItem, AccordionTrigger, AccordionPanel } from "@/components/ui/accordion";
import { ProyectoDialog } from "@/components/proyectos/proyecto-dialog";
import {
  ProyectoSecciones,
  type ResumenProyecto,
} from "@/components/proyectos/proyecto-secciones";
import { TipoMovimientoBadge } from "@/components/movimientos/tipo-movimiento-badge";
import { MunicipalSection } from "@/components/municipal/municipal-section";
import { ComputoSection2 } from "@/components/computos/computo-section-2";
import { PresupuestosSection } from "@/components/presupuestos/presupuestos-section";
import { DocumentacionSection } from "@/components/documentacion/documentacion-section";
import { TareasSection } from "@/components/tareas/tareas-section";
import { MinutasSection } from "@/components/minutas/minutas-section";
import { FlujoFondosSeccionServidor } from "@/components/flujo-fondos/flujo-fondos-seccion-servidor";
import { SeccionCargando } from "@/components/proyectos/seccion-cargando";
import { mapNivel } from "@/lib/niveles";
import { capitalizarOracion, formatFecha, formatNumeroPedido } from "@/lib/utils";

const ESTADO_LABELS = {
  ACTIVO: "Activo",
  PAUSADO: "Pausado",
  FINALIZADO: "Finalizado",
};

type MovimientoItem = {
  id: string;
  nombre: string;
  cantidad: number;
  cantidadEntregada?: number;
  unidad: string;
};

type MovimientoRow = {
  key: string;
  tipo: "PEDIDO" | "ENTREGA";
  fecha: Date;
  pedidoId: string;
  numeroPedido: number;
  proveedorNombre: string;
  itemsResumen: string;
  items: MovimientoItem[];
  notas: string | null;
  archivoUrl: string | null;
  numeroRemito?: string | null;
};

function resumirItems(nombres: string[]) {
  if (nombres.length === 0) return "Sin ítems";
  const visibles = nombres.slice(0, 3).join(", ");
  return nombres.length > 3 ? `${visibles} y ${nombres.length - 3} más` : visibles;
}

function plural(cantidad: number, singular: string, plural: string) {
  return cantidad === 1 ? singular : plural;
}

/**
 * Suma los movimientos de fondos en dólares. Los que están en pesos sin tipo
 * de cambio cargado no se pueden convertir y quedan afuera, igual que en el
 * consolidado del resumen de Flujo de fondos.
 */
function sumarUSD(movimientos: { tipo: string; monto: number; moneda: string; tipoCambio: number | null }[]) {
  return movimientos.reduce((acc, m) => {
    if (m.moneda === "USD") return acc + m.monto;
    if (m.tipoCambio) return acc + m.monto / m.tipoCambio;
    return acc;
  }, 0);
}

function formatUSD(valor: number) {
  return `USD ${valor.toLocaleString("es-AR", { maximumFractionDigits: 0 })}`;
}

/**
 * Pasa el porcentaje de honorarios (un Decimal de Prisma) al número que espera
 * el client component, o null si no está cargado.
 *
 * No alcanza con `valor ? Number(valor) : null`, porque un 0 es un porcentaje
 * válido y quedaría en null. Pero tampoco sirve comparar contra null a secas:
 * si el campo llega `undefined` —pasa con el cliente de Prisma desactualizado,
 * antes de reiniciar el dev server— `Number(undefined)` devuelve NaN, y un NaN
 * cuelga la pestaña entera. El estado de la sección se sincroniza con un
 * `if (prop !== prev)`, y como NaN nunca es igual a sí mismo, ese if se cumple
 * en cada render y React corta por "Too many re-renders". Por eso se exige un
 * número finito y todo lo demás cae en null.
 */
function aPorcentaje(valor: unknown): number | null {
  if (valor === null || valor === undefined) return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

export default async function ProyectoDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSeccion("proyectos");
  const tieneFlujoFondos = session.esAdmin || session.paginasPermitidas.includes("flujo-fondos");

  const { id } = await params;
  const [
    proyecto,
    pedidos,
    entregas,
    movimientosFondoRaw,
    nivelesRaw,
    tareasPendientes,
    tareasEnRevision,
    tareasCompletadas,
    tareasTotal,
    tareasAlta,
    tramitesPresentados,
    tramitesTotal,
    documentosPresentados,
    documentosTotal,
    itemsComputo,
    itemsComputados,
    minutasTotal,
    ultimaMinuta,
    decisionesMinutas,
    pedidosPresupuesto,
  ] = await Promise.all([
      prisma.proyecto.findUnique({ where: { id } }),
      prisma.pedido.findMany({
        where: { proyectoId: id },
        include: { proveedor: true, items: { include: { material: true } } },
      }),
      prisma.entrega.findMany({
        where: { pedido: { proyectoId: id } },
        include: {
          pedido: { include: { proveedor: true } },
          items: { include: { pedidoItem: { include: { material: true } } } },
        },
      }),
      // Para el saldo de la tarjeta de Flujo de fondos alcanzan cuatro campos de
      // cada movimiento. El resto de la sección (facturas, ventas, presupuesto…)
      // lo trae `FlujoFondosSeccionServidor` por su cuenta, detrás de un
      // Suspense, para que la portada no tenga que esperarlo.
      tieneFlujoFondos
        ? prisma.movimientoFondo.findMany({
            where: { proyectoId: id },
            select: { tipo: true, monto: true, moneda: true, tipoCambio: true },
          })
        : Promise.resolve([]),
      // Los niveles de la obra, cargados a mano desde "Editar datos". Sin
      // guardia de permisos: son un dato del proyecto, como el nombre o la
      // dirección, y los ve cualquiera que pueda ver la portada.
      prisma.nivelProyecto.findMany({ where: { proyectoId: id }, orderBy: { orden: "asc" } }),
      // Conteos para las tarjetas de la portada. Van como `count` en vez de
      // traer las filas: la portada solo muestra el número.
      prisma.tarea.count({ where: { proyectoId: id, estado: "PENDIENTE" } }),
      // Las que están esperando que alguien las controle. Se cuentan aparte
      // porque no son ni trabajo pendiente ni trabajo cerrado: si se sumaran a
      // las completadas, la portada diría que la obra está al día mientras hay
      // cosas trabadas esperando revisión.
      prisma.tarea.count({ where: { proyectoId: id, estado: "EN_REVISION" } }),
      prisma.tarea.count({ where: { proyectoId: id, estado: "COMPLETADA" } }),
      prisma.tarea.count({ where: { proyectoId: id } }),
      prisma.tarea.count({
        where: { proyectoId: id, estado: "PENDIENTE", prioridad: "ALTA" },
      }),
      prisma.tramiteMunicipal.count({ where: { proyectoId: id, estado: "PRESENTADO" } }),
      prisma.tramiteMunicipalTipo.count({ where: { activo: true } }),
      prisma.documento.count({ where: { proyectoId: id, estado: "PRESENTADO" } }),
      prisma.documentoTipo.count({
        where: {
          activo: true,
          OR: [{ proyectoId: null }, { proyectoId: id }],
          // El compartido y la copia propia son el mismo documento: si se
          // contaran los dos, el total del resumen subiría solo con renombrar.
          NOT: { reemplazadoPor: { some: { proyectoId: id } } },
        },
      }),
      // Sólo las secciones de "Cómputos 2", que es el único cómputo que queda:
      // el viejo se borró en noviembre de 2026 y el filtro evita que, si algún
      // día vuelve a aparecer una sección suelta del otro lado, infle el avance.
      prisma.computoItem.count({
        where: { proyectoId: id, seccion: { esComputos2: true } },
      }),
      // Los que ya tienen al menos una fila cargada. No se suma ninguna
      // cantidad: un cómputo mezcla m², m³, kg y unidades, y sumarlos daría un
      // número que no significa nada. Lo que sí mide el avance es cuántas
      // ítems están computados sobre cuántos hay.
      prisma.computoItem.count({
        where: { proyectoId: id, seccion: { esComputos2: true }, mediciones: { some: {} } },
      }),
      // Para la tarjeta de Minutas: cuántas hay, de cuándo es la última y
      // cuántas son decisiones, que es lo que no hay que perder de vista.
      prisma.minuta.count({ where: { proyectoId: id } }),
      prisma.minuta.findFirst({
        where: { proyectoId: id },
        orderBy: { fecha: "desc" },
        select: { fecha: true },
      }),
      prisma.minuta.count({ where: { proyectoId: id, categoria: { not: "OBRA" } } }),
      // Para la tarjeta de Presupuestos: cuántos llegaron, de cuántos rubros y
      // en cuántos pedidos falta decidir.
      prisma.pedidoPresupuesto.findMany({
        where: { proyectoId: id },
        select: { rubroId: true, elegidoId: true, _count: { select: { presupuestos: true } } },
      }),
    ]);

  if (!proyecto) {
    notFound();
  }

  // Los niveles de la obra se editan desde el mismo diálogo, así que se mapean
  // antes que él.
  const niveles = nivelesRaw.map(mapNivel);

  // El diálogo de edición es un client component, así que le pasamos solo los
  // campos que usa: `m2Vendibles` es un Decimal de Prisma y React no puede
  // serializarlo al cruzar el borde server → client.
  const proyectoEditable = {
    id: proyecto.id,
    nombre: proyecto.nombre,
    barrio: proyecto.barrio,
    direccion: proyecto.direccion,
    estado: proyecto.estado,
    descripcion: proyecto.descripcion,
    imagenUrl: proyecto.imagenUrl,
    brochureUrl: proyecto.brochureUrl,
    brochureNombre: proyecto.brochureNombre,
  };

  /**
   * Los botones de la portada, apilados con el brochure arriba de "Editar
   * datos". Van en una variable porque el encabezado se dibuja dos veces —una
   * versión sobre la foto del proyecto y otra sin foto— y los botones son los
   * mismos en las dos.
   *
   * El de brochure aparece solo si hay uno cargado: un botón que abre la nada
   * no dice qué falta hacer. Se sube desde "Editar datos".
   */

  /**
   * Los dos botones van sin fondo: letras blancas con una sombra difusa
   * detrás, en vez del parche de vidrio que tapaban antes.
   *
   * Sobre la foto, un fondo —aunque sea translúcido— seguía siendo un
   * rectángulo tapando parte de la imagen. Sin fondo la foto queda entera a
   * la vista, y la sombra (no un borde ni un relleno) es lo que mantiene el
   * texto legible aunque abajo haya una zona clara. En la portada sin foto
   * la sombra no hace falta para leerlo, pero tampoco molesta: ahí el fondo
   * es oscuro y el blanco ya contrasta solo.
   */
  const botonVidrio =
    "text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.7)] hover:bg-transparent hover:text-white hover:opacity-80 aria-expanded:bg-transparent aria-expanded:text-white";

  const acciones = (
    <div className="flex shrink-0 flex-col items-end gap-2">
      {proyecto.brochureUrl && (
        <Button
          variant="ghost"
          className={botonVidrio}
          nativeButton={false}
          render={
            <a href={proyecto.brochureUrl} target="_blank" rel="noopener noreferrer">
              Ver brochure
            </a>
          }
        />
      )}
      <ProyectoDialog
        proyecto={proyectoEditable}
        niveles={niveles}
        trigger={
          <Button variant="ghost" className={botonVidrio}>
            Editar datos
          </Button>
        }
      />
    </div>
  );

  const movimientos: MovimientoRow[] = [
    ...pedidos.map((p) => ({
      key: `pedido-${p.id}`,
      tipo: "PEDIDO" as const,
      fecha: p.fecha,
      pedidoId: p.id,
      numeroPedido: p.numero,
      proveedorNombre: p.proveedor.nombre,
      itemsResumen: resumirItems(p.items.map((i) => i.material.nombre)),
      items: p.items.map((i) => ({
        id: i.id,
        nombre: i.material.nombre,
        cantidad: Number(i.cantidadPedida),
        cantidadEntregada: Number(i.cantidadEntregada),
        unidad: i.unidad,
      })),
      notas: p.notas,
      archivoUrl: p.archivoUrl,
    })),
    ...entregas.map((e) => ({
      key: `entrega-${e.id}`,
      tipo: "ENTREGA" as const,
      fecha: e.fecha,
      pedidoId: e.pedidoId,
      numeroPedido: e.pedido.numero,
      proveedorNombre: e.pedido.proveedor.nombre,
      itemsResumen: resumirItems(e.items.map((i) => i.pedidoItem.material.nombre)),
      items: e.items.map((i) => ({
        id: i.id,
        nombre: i.pedidoItem.material.nombre,
        cantidad: Number(i.cantidad),
        unidad: i.pedidoItem.unidad,
      })),
      notas: e.notas,
      archivoUrl: e.remitoUrl,
      numeroRemito: e.numeroRemito,
    })),
  ].sort((a, b) => b.fecha.getTime() - a.fecha.getTime());

  const movimientosFondo = movimientosFondoRaw.map((m) => ({
    tipo: m.tipo,
    monto: Number(m.monto),
    moneda: m.moneda,
    tipoCambio: m.tipoCambio ? Number(m.tipoCambio) : null,
  }));
  const aportadoUSD = sumarUSD(movimientosFondo.filter((m) => m.tipo === "APORTE"));
  const gastadoUSD = sumarUSD(movimientosFondo.filter((m) => m.tipo === "GASTO"));

  const saldoUSD = aportadoUSD - gastadoUSD;
  const ultimoMovimiento = movimientos[0];

  const pedidosCotizados = pedidosPresupuesto.filter((p) => p._count.presupuestos > 0);
  const presupuestosTotal = pedidosCotizados.reduce((acc, p) => acc + p._count.presupuestos, 0);
  const presupuestosSinElegir = pedidosCotizados.filter((p) => p.elegidoId === null).length;

  const resumen: ResumenProyecto = {
    movimientos: {
      valor: String(movimientos.length),
      detalle: movimientos.length === 1 ? "movimiento registrado" : "movimientos registrados",
      progreso: null,
      tono: "neutral",
      chips: [
        { etiqueta: "Pedidos", valor: String(pedidos.length) },
        { etiqueta: "Entregas", valor: String(entregas.length) },
        ...(ultimoMovimiento
          ? [{ etiqueta: "Último", valor: formatFecha(ultimoMovimiento.fecha) }]
          : []),
      ],
    },
    tareas: {
      valor: String(tareasPendientes),
      detalle: tareasTotal === 0 ? "sin tareas cargadas" : plural(tareasPendientes, "tarea pendiente", "tareas pendientes"),
      // El avance de tareas es cuántas se completaron sobre el total. Se cuentan
      // las completadas de verdad y no "las que no están pendientes": lo que
      // está en revisión todavía no se aprobó y puede volver.
      progreso: tareasTotal > 0 ? { hechos: tareasCompletadas, total: tareasTotal } : null,
      // Verde recién cuando no queda nada abierto, ni pendiente ni esperando
      // que lo miren.
      tono: tareasPendientes === 0 && tareasEnRevision === 0 ? "ok" : "alerta",
      chips: [
        ...(tareasAlta > 0 ? [{ etiqueta: "Prioridad alta", valor: String(tareasAlta) }] : []),
        ...(tareasEnRevision > 0
          ? [{ etiqueta: "En revisión", valor: String(tareasEnRevision) }]
          : []),
      ],
    },
    municipal: {
      valor: `${tramitesPresentados}/${tramitesTotal}`,
      detalle: "trámites presentados",
      progreso: { hechos: tramitesPresentados, total: tramitesTotal },
      tono: tramitesTotal > 0 && tramitesPresentados === tramitesTotal ? "ok" : "neutral",
      chips: [{ etiqueta: "Faltan", valor: String(Math.max(0, tramitesTotal - tramitesPresentados)) }],
    },
    documentacion: {
      valor: `${documentosPresentados}/${documentosTotal}`,
      detalle: "documentos cargados",
      progreso: { hechos: documentosPresentados, total: documentosTotal },
      tono: documentosTotal > 0 && documentosPresentados === documentosTotal ? "ok" : "neutral",
      chips: [
        { etiqueta: "Faltan", valor: String(Math.max(0, documentosTotal - documentosPresentados)) },
      ],
    },
    computo: {
      valor: itemsComputo === 0 ? "—" : `${itemsComputados}/${itemsComputo}`,
      detalle: itemsComputo === 0 ? "sin ítems cargados" : "ítems computados",
      progreso: itemsComputo > 0 ? { hechos: itemsComputados, total: itemsComputo } : null,
      tono: itemsComputo > 0 && itemsComputados === itemsComputo ? "ok" : "neutral",
      chips:
        itemsComputo > 0
          ? [{ etiqueta: "Faltan computar", valor: String(itemsComputo - itemsComputados) }]
          : [],
    },
    presupuestos: {
      valor: String(presupuestosTotal),
      detalle: plural(presupuestosTotal, "presupuesto recibido", "presupuestos recibidos"),
      progreso: null,
      tono: "neutral",
      chips: [
        ...(pedidosCotizados.length > 0
          ? [
              {
                etiqueta: "Rubros cotizados",
                valor: String(new Set(pedidosCotizados.map((p) => p.rubroId)).size),
              },
            ]
          : []),
        ...(presupuestosSinElegir > 0
          ? [{ etiqueta: "Sin elegir", valor: String(presupuestosSinElegir) }]
          : []),
      ],
    },
    minutas: {
      valor: String(minutasTotal),
      detalle: minutasTotal === 0 ? "sin minutas cargadas" : plural(minutasTotal, "minuta de obra", "minutas de obra"),
      progreso: null,
      tono: "neutral",
      chips: [
        ...(ultimaMinuta
          ? [{ etiqueta: "Última", valor: formatFecha(ultimaMinuta.fecha) }]
          : []),
        ...(decisionesMinutas > 0
          ? [{ etiqueta: "Decisiones", valor: String(decisionesMinutas) }]
          : []),
      ],
    },
    flujoFondos: tieneFlujoFondos
      ? {
          valor: formatUSD(saldoUSD),
          detalle: "saldo disponible",
          // El avance es cuánto del total aportado ya se gastó.
          progreso: aportadoUSD > 0 ? { hechos: gastadoUSD, total: aportadoUSD } : null,
          // Un saldo negativo es plata que falta, no algo a revisar: va en rojo
          // y no en el naranja que la app usa para "prestá atención".
          tono: saldoUSD < 0 ? "error" : "neutral",
          chips: [
            { etiqueta: "Aportado", valor: formatUSD(aportadoUSD) },
            { etiqueta: "Gastado", valor: formatUSD(gastadoUSD) },
          ],
        }
      : null,
  };

  return (
    <div>
      <div className="border-b border-neutral-800 pb-4">
        {proyecto.imagenUrl ? (
          <div className="relative h-64 w-full overflow-hidden rounded-xl sm:h-72">
            {/* Con next/image y no un <img> suelto: las fotos se suben tal como
                salen del celular (hay portadas de 3 MB) y así el navegador
                recibe una versión achicada al ancho de la pantalla. `priority`
                porque es lo primero que se ve de la obra. */}
            <Image
              src={proyecto.imagenUrl}
              alt={proyecto.nombre}
              fill
              priority
              sizes="(min-width: 768px) calc(100vw - 14rem), 100vw"
              className="object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
            {/* Los botones van abajo, al lado del nombre, y no arriba en su
                propia esquina: así quedan a la vista sin tapar la foto con
                una caja aparte. `items-end` los pega al renglón de abajo
                del título, que es más alto cuando hay barrio y dirección. */}
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 sm:p-6">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-3xl font-semibold tracking-tight text-white">{proyecto.nombre}</h1>
                  <Badge variant={proyecto.estado === "ACTIVO" ? "secondary" : "outline"}>
                    {ESTADO_LABELS[proyecto.estado]}
                  </Badge>
                </div>
                {proyecto.barrio && (
                  <p className="text-sm text-white/80">{capitalizarOracion(proyecto.barrio)}</p>
                )}
                <p className="text-sm text-white/80">
                  {proyecto.direccion ? capitalizarOracion(proyecto.direccion) : "Sin dirección"}
                </p>
              </div>
              {acciones}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-3xl font-semibold tracking-tight">{proyecto.nombre}</h1>
                <Badge variant={proyecto.estado === "ACTIVO" ? "secondary" : "outline"}>
                  {ESTADO_LABELS[proyecto.estado]}
                </Badge>
              </div>
              {proyecto.barrio && (
                <p className="text-sm text-muted-foreground">{capitalizarOracion(proyecto.barrio)}</p>
              )}
              <p className="text-sm text-muted-foreground">
                {proyecto.direccion ? capitalizarOracion(proyecto.direccion) : "Sin dirección"}
              </p>
            </div>
            {/* Sin foto no hay dónde "abajo" apoyarse salvo el propio texto:
                los botones van en su renglón, debajo del nombre y la
                dirección, en vez de al lado como antes. */}
            <div className="flex justify-end">{acciones}</div>
          </div>
        )}

        {proyecto.descripcion && (
          <p className="mt-4 text-sm text-muted-foreground">{proyecto.descripcion}</p>
        )}
      </div>

      <ProyectoSecciones
        resumen={resumen}
        movimientos={
          movimientos.length === 0 ? (
            <div className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
              Todavía no hay pedidos ni entregas cargados para este proyecto.
            </div>
          ) : (
            <Accordion multiple className="flex flex-col gap-2">
              {movimientos.map((m) => (
                <div key={m.key} className="rounded-md border">
                  <AccordionItem value={m.key} className="border-0">
                    <AccordionTrigger className="px-3 py-3">
                      <div className="flex w-full min-w-0 items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <TipoMovimientoBadge tipo={m.tipo} />
                            <p className="font-medium">{m.proveedorNombre}</p>
                          </div>
                          <p className="mt-1 truncate text-xs text-muted-foreground">
                            {m.itemsResumen}
                          </p>
                        </div>
                        <p className="shrink-0 text-xs text-muted-foreground">
                          {formatFecha(m.fecha)}
                        </p>
                      </div>
                    </AccordionTrigger>
                    <AccordionPanel className="px-3">
                      <div className="flex flex-col gap-3 border-t pt-3">
                        <p className="text-xs text-muted-foreground">
                          Pedido #{formatNumeroPedido(m.numeroPedido)}
                          {m.tipo === "ENTREGA" && m.numeroRemito && ` · Remito ${m.numeroRemito}`}
                        </p>
                        <ul className="flex flex-col gap-1 text-sm">
                          {m.items.map((item) => (
                            <li key={item.id} className="flex items-center justify-between gap-3">
                              <span>{item.nombre}</span>
                              <span className="shrink-0 text-muted-foreground">
                                {m.tipo === "PEDIDO"
                                  ? `${item.cantidadEntregada}/${item.cantidad} ${item.unidad}`
                                  : `${item.cantidad} ${item.unidad}`}
                              </span>
                            </li>
                          ))}
                        </ul>
                        {m.notas && <p className="text-sm text-muted-foreground">{m.notas}</p>}
                        <div className="flex items-center gap-3 text-xs">
                          {m.archivoUrl && (
                            <a
                              href={m.archivoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline"
                            >
                              {m.tipo === "PEDIDO" ? "Ver archivo adjunto" : "Ver remito"}
                            </a>
                          )}
                          <Link href={`/pedidos/${m.pedidoId}`} className="ml-auto underline">
                            Ver pedido completo
                          </Link>
                        </div>
                      </div>
                    </AccordionPanel>
                  </AccordionItem>
                </div>
              ))}
            </Accordion>
          )
        }
        // Cada sección consulta la base por su cuenta y va envuelta en su propio
        // Suspense: así la portada (las tarjetas) se manda apenas están los
        // conteos, sin esperar a las secciones, que siguen llegando por detrás
        // mientras se mira la portada. Antes la página esperaba todo junto y en
        // el celular cada obra tardaba en abrir. Si alguien toca una tarjeta
        // antes de que su sección termine de llegar, ve `SeccionCargando`.
        tareas={
          <Suspense fallback={<SeccionCargando />}>
            <TareasSection proyectoId={proyecto.id} />
          </Suspense>
        }
        minutas={
          <Suspense fallback={<SeccionCargando />}>
            <MinutasSection proyectoId={proyecto.id} />
          </Suspense>
        }
        municipal={
          <Suspense fallback={<SeccionCargando />}>
            <MunicipalSection proyectoId={proyecto.id} />
          </Suspense>
        }
        documentacion={
          <Suspense fallback={<SeccionCargando />}>
            <DocumentacionSection proyectoId={proyecto.id} />
          </Suspense>
        }
        computo={
          <Suspense fallback={<SeccionCargando />}>
            <ComputoSection2 proyectoId={proyecto.id} proyectoNombre={proyecto.nombre} />
          </Suspense>
        }
        presupuestos={
          <Suspense fallback={<SeccionCargando />}>
            <PresupuestosSection proyectoId={proyecto.id} proyectoNombre={proyecto.nombre} />
          </Suspense>
        }
        flujoFondos={
          tieneFlujoFondos ? (
            <Suspense fallback={<SeccionCargando />}>
              <FlujoFondosSeccionServidor
                proyectoId={proyecto.id}
                proyectoNombre={proyecto.nombre}
                m2Vendibles={proyecto.m2Vendibles ? Number(proyecto.m2Vendibles) : null}
                porcentajeHonorarios={aPorcentaje(proyecto.porcentajeHonorarios)}
                // Se manda "AAAA-MM-DD" y no el Date: cruza a un client component,
                // donde un Date se serializa a UTC y volvería a introducir el
                // corrimiento de día que updateFechaObra evita guardando a mediodía.
                fechaInicio={
                  proyecto.fechaInicio ? proyecto.fechaInicio.toISOString().slice(0, 10) : null
                }
                duracionMeses={proyecto.duracionMeses}
              />
            </Suspense>
          ) : null
        }
      />
    </div>
  );
}
