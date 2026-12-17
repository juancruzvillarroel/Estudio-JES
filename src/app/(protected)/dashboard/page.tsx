import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSeccion } from "@/lib/dal";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FilaEvento } from "@/components/calendario/calendario-mensual";
import {
  agruparPorDia,
  claveDia,
  claveMes,
  eventoInclude,
  filtroEnDias,
  filtroEventosDe,
  mapEvento,
  nombreDia,
  sumarDias,
} from "@/lib/calendario";

/** Cuántos días para adelante mira "Próximos eventos". */
const DIAS_AGENDA = 7;

export default async function DashboardPage() {
  const session = await requireSeccion("dashboard");

  // Lo de hoy y la próxima semana que le toca a quien entra: donde lo invitaron
  // y lo que es de todo el equipo. Lo que ya terminó hoy deja de aparecer.
  const ahora = new Date();
  const ahoraEnMs = ahora.getTime();
  const hoy = claveDia(ahora);
  // Las dos consultas van juntas y no una detrás de la otra: no dependen entre
  // sí, y en serie el Inicio pagaba dos viajes a la base en vez de uno.
  const [eventosRaw, proyectos] = await Promise.all([
    prisma.evento.findMany({
      where: {
        AND: [filtroEventosDe(session.userId), filtroEnDias(hoy, sumarDias(hoy, DIAS_AGENDA))],
      },
      include: eventoInclude,
      orderBy: { inicio: "asc" },
    }),
    prisma.proyecto.findMany({
      where: { estado: "ACTIVO" },
      include: {
        pedidos: {
          where: { estado: { in: ["PENDIENTE", "PARCIAL"] } },
          include: { proveedor: true, items: { include: { material: true } } },
        },
      },
      orderBy: { nombre: "asc" },
    }),
  ]);
  // Un evento sin hora de fin se sigue mostrando hasta una hora después de
  // empezar: un llenado de las 8 no desaparece del Inicio a las 8 y un minuto.
  const haceUnaHora = new Date(ahoraEnMs - 60 * 60 * 1000).toISOString();
  const proximos = eventosRaw
    .map(mapEvento)
    .filter((e) => e.todoElDia || (e.fin ?? e.inicio) >= haceUnaHora);

  // Los de varios días (vacaciones) se muestran una sola vez, en el primer día
  // que entra en la lista: repetidos en cada día de la semana taparían el
  // resto, y el renglón ya dice de cuándo a cuándo son.
  const yaMostrados = new Set<string>();
  const porDia = new Map<string, typeof proximos>();
  for (const [dia, eventos] of agruparPorDia(proximos)) {
    if (dia < hoy || dia > sumarDias(hoy, DIAS_AGENDA)) continue;
    const nuevos = eventos.filter((e) => !yaMostrados.has(e.id));
    nuevos.forEach((e) => yaMostrados.add(e.id));
    if (nuevos.length > 0) porDia.set(dia, nuevos);
  }


  const resumenes = proyectos.map((proyecto) => {
    const pendientes = proyecto.pedidos.filter((p) => p.estado === "PENDIENTE").length;
    const parciales = proyecto.pedidos.filter((p) => p.estado === "PARCIAL").length;

    const faltantesPorMaterial = new Map<
      string,
      { nombre: string; unidad: string; cantidad: number; proveedorNombre: string }
    >();
    for (const pedido of proyecto.pedidos) {
      for (const item of pedido.items) {
        const falta = Number(item.cantidadPedida) - Number(item.cantidadEntregada);
        if (falta <= 0) continue;
        const clave = `${item.materialId}-${pedido.proveedorId}`;
        const acumulado = faltantesPorMaterial.get(clave);
        if (acumulado) {
          acumulado.cantidad += falta;
        } else {
          faltantesPorMaterial.set(clave, {
            nombre: item.material.nombre,
            unidad: item.unidad,
            cantidad: falta,
            proveedorNombre: pedido.proveedor.nombre,
          });
        }
      }
    }

    return {
      proyecto,
      pendientes,
      parciales,
      faltantes: Array.from(faltantesPorMaterial.values()),
    };
  });

  const conAbastecimientoAbierto = resumenes.filter((r) => r.pendientes + r.parciales > 0);

  return (
    <div>
      <div className="border-b border-neutral-800 pb-4">
        <h1 className="text-3xl font-semibold tracking-tight">Inicio</h1>
        <p className="mt-1 whitespace-nowrap text-xs text-muted-foreground sm:text-sm">
          Agenda y abastecimiento de proyectos activos en un solo lugar.
        </p>
      </div>

      <section className="mt-6 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Próximos eventos</h2>
          <Link href="/calendario" className="text-sm text-muted-foreground hover:text-foreground">
            Ver calendario
          </Link>
        </div>
        {porDia.size === 0 ? (
          <p className="text-sm text-muted-foreground">
            No hay nada agendado para hoy ni para los próximos {DIAS_AGENDA} días.
          </p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {[...porDia.entries()].map(([dia, eventos]) => (
              // `min-w-0`: en la grilla, sin esto la columna se estira al largo
              // del renglón más largo (un "Del 14 de diciembre al 20 de
              // diciembre") y en el celular la página se corría de costado en
              // vez de recortar el título con puntos suspensivos.
              <div key={dia} className="flex min-w-0 flex-col gap-1.5">
                <p
                  className={
                    dia === hoy
                      ? "text-xs font-semibold capitalize"
                      : "text-xs font-medium capitalize text-muted-foreground"
                  }
                >
                  {dia === hoy ? `Hoy, ${nombreDia(dia)}` : nombreDia(dia)}
                </p>
                {eventos.map((e) => (
                  <Link key={e.id} href={`/calendario?mes=${claveMes(dia)}`} className="hover:opacity-80">
                    <FilaEvento evento={e} />
                  </Link>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>

      <h2 className="mt-8 text-lg font-semibold">Abastecimiento</h2>

      {conAbastecimientoAbierto.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">
          No hay pedidos pendientes ni parciales en proyectos activos. Todo al día.
        </p>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {conAbastecimientoAbierto.map(({ proyecto, pendientes, parciales, faltantes }) => (
            <Link key={proyecto.id} href={`/proyectos/${proyecto.id}`}>
              <Card className="h-full transition-colors hover:bg-muted/50">
                <CardHeader className="flex flex-row items-start justify-between gap-2 bg-neutral-800 py-3">
                  <CardTitle className="text-base font-bold text-white">{proyecto.nombre}</CardTitle>
                  <div className="flex gap-1">
                    {pendientes > 0 && <Badge variant="secondary">{pendientes} pendientes</Badge>}
                    {parciales > 0 && <Badge variant="secondary">{parciales} parciales</Badge>}
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-xs font-medium text-muted-foreground">Faltan:</p>
                  <ul className="mt-1 space-y-1.5 text-sm text-error">
                    {faltantes.slice(0, 4).map((f) => (
                      <li key={`${f.nombre}-${f.proveedorNombre}`} className="flex flex-col">
                        <span>
                          {f.cantidad} {f.unidad} de {f.nombre}
                        </span>
                        <span className="text-xs font-medium text-foreground">{f.proveedorNombre}</span>
                      </li>
                    ))}
                    {faltantes.length > 4 && (
                      <li className="text-muted-foreground">y {faltantes.length - 4} más...</li>
                    )}
                  </ul>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
