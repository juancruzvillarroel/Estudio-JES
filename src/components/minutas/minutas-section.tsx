import Link from "next/link";
import { Plus } from "lucide-react";
import { prisma } from "@/lib/db";
import { verifySession } from "@/lib/dal";
import { buttonVariants } from "@/components/ui/button";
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
    <div className="flex flex-col gap-4">
      {/* La carga va a la pantalla del asistente y no a un diálogo: en el
          celular, grabar y revisar los puntos necesita la pantalla entera. */}
      <Link
        href={`/minutas/nueva?obra=${proyectoId}`}
        className={buttonVariants({ className: "h-11 self-start px-4 text-base sm:h-9 sm:text-sm" })}
      >
        <Plus />
        Nueva minuta
      </Link>
      <LineaTiempoMinutas
        minutas={minutasRaw.map(mapMinuta)}
        mostrarObra={false}
        usuarioId={session.userId}
        esAdmin={session.esAdmin}
      />
    </div>
  );
}
