import { Bloque, FilasEsqueleto } from "@/components/layout/esqueletos";

/**
 * Respaldo para las pantallas que no tienen un esqueleto propio (el detalle de
 * un pedido o de un proveedor, los formularios). No sabe qué título va, así
 * que lo dibuja como barra; las pantallas del menú tienen el suyo con el
 * título escrito. Ver `components/layout/esqueletos.tsx` para el porqué.
 */
export default function Cargando() {
  return (
    <div role="status" aria-label="Cargando">
      <div className="flex flex-col gap-2 border-b border-neutral-800 pb-4">
        <Bloque className="h-8 w-48" />
        <Bloque className="h-4 w-64 max-w-full" />
      </div>
      <div className="mt-6">
        <FilasEsqueleto />
      </div>
    </div>
  );
}
