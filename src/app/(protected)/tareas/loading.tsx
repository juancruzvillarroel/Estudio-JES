import { PantallaCargando } from "@/components/layout/esqueletos";

export default function Cargando() {
  return (
    <PantallaCargando
      titulo="Tareas"
      subtitulo="Pendientes de todas las obras. Filtrá por obra, rubro o persona asignada."
      conBoton
    />
  );
}
