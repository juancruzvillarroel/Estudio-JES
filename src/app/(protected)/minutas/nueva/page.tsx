import { prisma } from "@/lib/db";
import { verifySession } from "@/lib/dal";
import { diaHoyArgentina } from "@/lib/facturas";
import { AsistenteMinuta } from "@/components/minutas/asistente-minuta";

export default async function NuevaMinutaPage({
  searchParams,
}: {
  searchParams: Promise<{ obra?: string }>;
}) {
  await verifySession();
  const { obra } = await searchParams;

  // Solo las obras activas: es a las que se va. Si se entra desde la portada
  // de una obra terminada, igual se la ofrece para no dejar el botón muerto.
  const obras = await prisma.proyecto.findMany({
    where: { OR: [{ estado: "ACTIVO" }, ...(obra ? [{ id: obra }] : [])] },
    orderBy: { nombre: "asc" },
    select: { id: true, nombre: true },
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="border-b border-neutral-800 pb-4">
        <h1 className="text-3xl font-semibold tracking-tight">Nueva minuta</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Grabá un audio o escribí lo que pasó en la obra; la IA lo ordena en puntos y vos lo revisás.
        </p>
      </div>
      <AsistenteMinuta obras={obras} obraInicial={obra ?? null} hoy={diaHoyArgentina()} />
    </div>
  );
}
