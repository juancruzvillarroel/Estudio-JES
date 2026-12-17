import { Bloque, EncabezadoEsqueleto } from "@/components/layout/esqueletos";

export default function Cargando() {
  return (
    <div role="status" aria-label="Cargando Inicio">
      <EncabezadoEsqueleto
        titulo="Inicio"
        subtitulo="Agenda y abastecimiento de proyectos activos en un solo lugar."
      />
      <div className="mt-6 flex flex-col gap-4">
        <Bloque className="h-40 w-full rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Bloque key={i} className="h-36 rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}
