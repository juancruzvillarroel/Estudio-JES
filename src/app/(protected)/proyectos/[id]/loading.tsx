import { Bloque } from "@/components/layout/esqueletos";

/**
 * La portada de una obra: la foto con el nombre y las tarjetas de cada
 * sección. Las tarjetas copian la grilla de `ProyectoSecciones` para que, al
 * llegar los datos, nada salte de lugar.
 */
export default function Cargando() {
  return (
    <div role="status" aria-label="Cargando proyecto">
      <div className="border-b border-neutral-800 pb-4">
        <Bloque className="h-64 w-full rounded-xl sm:h-72" />
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Bloque key={i} className="h-44 rounded-xl lg:col-span-2" />
        ))}
      </div>
    </div>
  );
}
