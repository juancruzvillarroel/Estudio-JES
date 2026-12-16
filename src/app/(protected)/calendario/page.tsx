import { prisma } from "@/lib/db";
import { verifySession } from "@/lib/dal";
import {
  claveDia,
  claveMes,
  diasDeLaGrilla,
  esClaveDia,
  esClaveMes,
  esVista,
  eventoInclude,
  filtroEnDias,
  lunesDe,
  mapEvento,
  sumarDias,
} from "@/lib/calendario";
import { CalendarioMensual } from "@/components/calendario/calendario-mensual";

export default async function CalendarioPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; vista?: string; semana?: string }>;
}) {
  // Sin permiso de sección, igual que Tareas: la agenda es de todo el equipo.
  await verifySession();

  const params = await searchParams;
  const hoy = claveDia(new Date());
  const vista = esVista(params.vista) ? params.vista : "mes";

  // El período a mostrar vive en la URL, así las flechas, el selector y el
  // botón de atrás del navegador funcionan como links comunes. En las vistas
  // de semana se guarda el lunes; si llega otro día, se corre a su lunes.
  const lunes = lunesDe(esClaveDia(params.semana) ? params.semana : hoy);
  const mes =
    vista === "mes" ? (esClaveMes(params.mes) ? params.mes : claveMes(hoy)) : claveMes(lunes);

  // Se traen los días de toda la grilla: en el mes, también las puntas de la
  // primera y la última semana. En la semana laboral se piden igual los siete
  // días; el fin de semana solo no se dibuja.
  const dias = vista === "mes" ? diasDeLaGrilla(mes) : [lunes, sumarDias(lunes, 6)];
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
          Reuniones, llenados, entregas, inspecciones y vacaciones de todas las obras.
        </p>
      </div>
      <CalendarioMensual
        vista={vista}
        mes={mes}
        lunes={lunes}
        hoy={hoy}
        eventos={eventos.map(mapEvento)}
        proyectos={proyectos}
        usuarios={usuarios}
      />
    </div>
  );
}
