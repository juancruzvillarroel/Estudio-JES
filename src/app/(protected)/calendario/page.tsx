import { prisma } from "@/lib/db";
import { verifySession } from "@/lib/dal";
import {
  claveDia,
  claveMes,
  diasDeLaGrilla,
  esClaveMes,
  eventoInclude,
  filtroEnDias,
  mapEvento,
} from "@/lib/calendario";
import { CalendarioMensual } from "@/components/calendario/calendario-mensual";

export default async function CalendarioPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  // Sin permiso de sección, igual que Tareas: la agenda es de todo el equipo.
  await verifySession();

  const { mes: mesPedido } = await searchParams;
  const hoy = claveDia(new Date());
  const mes = esClaveMes(mesPedido) ? mesPedido : claveMes(hoy);

  // Se traen los días de toda la grilla, no solo los del mes: las puntas de la
  // primera y la última semana también se dibujan.
  const dias = diasDeLaGrilla(mes);
  const [eventos, proyectos, usuarios] = await Promise.all([
    prisma.evento.findMany({
      where: filtroEnDias(dias[0], dias[dias.length - 1]),
      include: eventoInclude,
      orderBy: { inicio: "asc" },
    }),
    prisma.proyecto.findMany({
      where: { estado: "ACTIVO" },
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true },
    }),
    prisma.user.findMany({ orderBy: { nombre: "asc" }, select: { id: true, nombre: true } }),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div className="border-b border-neutral-800 pb-4">
        <h1 className="text-3xl font-semibold tracking-tight">Calendario</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Reuniones, llenados, entregas e inspecciones de todas las obras.
        </p>
      </div>
      <CalendarioMensual
        mes={mes}
        hoy={hoy}
        eventos={eventos.map(mapEvento)}
        proyectos={proyectos}
        usuarios={usuarios}
      />
    </div>
  );
}
