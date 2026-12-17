import { PantallaCargando } from "@/components/layout/esqueletos";

export default function Cargando() {
  return (
    <PantallaCargando
      titulo="Usuarios"
      subtitulo="Altas, edición y bajas de los usuarios que pueden acceder al sistema."
      filas={5}
    />
  );
}
