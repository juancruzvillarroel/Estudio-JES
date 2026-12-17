import { prisma } from "@/lib/db";
import { verifySession } from "@/lib/dal";
import { diaHoyArgentina } from "@/lib/facturas";
import { LineaTiempoMinutas } from "@/components/minutas/linea-tiempo-minutas";
import { mapMinuta, minutaInclude } from "@/lib/minutas";

export default async function MinutasPage({
  searchParams,
}: {
  searchParams: Promise<{ obra?: string }>;
}) {
  // Sin permiso de sección, igual que Tareas y Calendario: cualquiera del
  // equipo puede salir de una obra con algo para anotar.
  const session = await verifySession();
  const { obra } = await searchParams;

  const [minutasRaw, obras] = await Promise.all([
    prisma.minuta.findMany({
      include: minutaInclude,
      // Las del mismo día, la última cargada arriba.
      orderBy: [{ fecha: "desc" }, { createdAt: "desc" }],
    }),
    prisma.proyecto.findMany({ orderBy: { nombre: "asc" }, select: { id: true, nombre: true } }),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div className="border-b border-neutral-800 pb-4">
        <h1 className="text-3xl font-semibold tracking-tight">Minutas de obra</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          La agenda de cada obra, día por día, y las decisiones que se van tomando.
        </p>
      </div>

      <LineaTiempoMinutas
        minutas={minutasRaw.map(mapMinuta)}
        obras={obras}
        obraInicial={obra && obras.some((o) => o.id === obra) ? obra : null}
        hoy={diaHoyArgentina()}
        usuarioId={session.userId}
        esAdmin={session.esAdmin}
      />
    </div>
  );
}
