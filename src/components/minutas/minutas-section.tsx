import { prisma } from "@/lib/db";
import { verifySession } from "@/lib/dal";
import { diaHoyArgentina } from "@/lib/facturas";
import { mapMinuta, minutaInclude } from "@/lib/minutas";
import { LineaTiempoMinutas } from "./linea-tiempo-minutas";

/** Las minutas de una obra, dentro de su portada. */
export async function MinutasSection({ proyectoId }: { proyectoId: string }) {
  const [session, minutasRaw] = await Promise.all([
    verifySession(),
    prisma.minuta.findMany({
      where: { proyectoId },
      include: minutaInclude,
      orderBy: [{ fecha: "desc" }, { createdAt: "desc" }],
    }),
  ]);

  return (
    <LineaTiempoMinutas
      minutas={minutasRaw.map(mapMinuta)}
      // La única obra posible es esta: la nota va directo acá y no hay nada
      // que asignar.
      obras={[]}
      obraFija={proyectoId}
      hoy={diaHoyArgentina()}
      usuarioId={session.userId}
      esAdmin={session.esAdmin}
    />
  );
}
