import { Bloque, EncabezadoEsqueleto } from "@/components/layout/esqueletos";

export default function Cargando() {
  return (
    <div role="status" aria-label="Cargando Calendario" className="flex flex-col gap-6">
      <EncabezadoEsqueleto
        titulo="Calendario"
        subtitulo="Reuniones, llenados, entregas, inspecciones y vacaciones de todas las obras."
      />
      <div className="flex items-center justify-between gap-3">
        <Bloque className="h-8 w-40" />
        <Bloque className="h-8 w-24" />
      </div>
      <Bloque className="h-[28rem] w-full rounded-xl" />
    </div>
  );
}
