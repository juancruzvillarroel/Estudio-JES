import { prisma } from "@/lib/db";
import { verifySession } from "@/lib/dal";
import { Sidebar } from "@/components/layout/sidebar";
import { MobileNav } from "@/components/layout/mobile-nav";
import { BurbujaMicrofono } from "@/components/minutas/burbuja-microfono";
import {
  agruparPorDia,
  claveDia,
  eventoInclude,
  filtroEnDias,
  filtroEventosDe,
  mapEvento,
} from "@/lib/calendario";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await verifySession();
  const puedeVerProyectos = session.esAdmin || session.paginasPermitidas.includes("proyectos");
  // La campanita está en todas las páginas, así que sus datos se piden acá.
  // "Hoy" son los eventos del día que le tocan a esta persona; se calculan en
  // cada carga en vez de guardarse como avisos, así siempre están al día.
  const hoy = claveDia(new Date());
  const [proyectos, notificaciones, sinLeer, eventosHoy] = await Promise.all([
    puedeVerProyectos
      ? prisma.proyecto.findMany({ orderBy: { nombre: "asc" }, select: { id: true, nombre: true } })
      : Promise.resolve([]),
    prisma.notificacion.findMany({
      where: { userId: session.userId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, texto: true, url: true, leida: true, createdAt: true },
    }),
    prisma.notificacion.count({ where: { userId: session.userId, leida: false } }),
    prisma.evento.findMany({
      where: { AND: [filtroEventosDe(session.userId), filtroEnDias(hoy, hoy)] },
      include: eventoInclude,
      orderBy: { inicio: "asc" },
    }),
  ]);

  const campanita = {
    notificaciones: notificaciones.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() })),
    sinLeer,
    hoy: [...(agruparPorDia(eventosHoy.map(mapEvento)).get(hoy) ?? [])],
  };

  return (
    <div className="flex min-h-screen">
      <Sidebar
        nombre={session.nombre}
        esAdmin={session.esAdmin}
        paginasPermitidas={session.paginasPermitidas}
        proyectos={proyectos}
        campanita={campanita}
      />
      {/* `pt-14` en el celular: deja lugar a la franja fija de arriba con el
          menú de tres rayitas (ver MobileNav). */}
      <main className="min-w-0 flex-1 pt-14 md:ml-56 md:pt-0">
        {/* Sin ancho máximo: el contenido usa toda la pantalla y el margen es
            solo el aire del padding, que crece con el viewport. Había un
            max-w-5xl acá que dejaba dos franjas blancas enormes en cualquier
            monitor grande, y las tablas anchas —flujo de fondos, presupuesto,
            cronograma— son justo las que más lugar necesitan. */}
        <div className="p-4 md:px-8 md:py-8 2xl:px-12">{children}</div>
      </main>
      <MobileNav
        nombre={session.nombre}
        proyectos={proyectos}
        esAdmin={session.esAdmin}
        paginasPermitidas={session.paginasPermitidas}
        campanita={campanita}
      />
      {/* En todas las pantallas: tocar y hablar para dejar una minuta. */}
      <BurbujaMicrofono />
    </div>
  );
}
