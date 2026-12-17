import { Bloque, EncabezadoEsqueleto } from "@/components/layout/esqueletos";

export default function Cargando() {
  return (
    <div role="status" aria-label="Cargando Proyectos">
      <EncabezadoEsqueleto titulo="Proyectos" subtitulo="Todas las obras del estudio." conBoton />
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="overflow-hidden rounded-xl border">
            <Bloque className="h-40 w-full rounded-none" />
            <div className="flex flex-col gap-2 p-3">
              <Bloque className="h-4 w-1/2" />
              <Bloque className="h-3 w-2/3" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
