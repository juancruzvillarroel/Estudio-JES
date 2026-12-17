import { PantallaCargando } from "@/components/layout/esqueletos";

export default function Cargando() {
  return (
    <PantallaCargando
      titulo="Inventario"
      subtitulo="Stock de materiales almacenados en el estudio."
      solapas={2}
    />
  );
}
