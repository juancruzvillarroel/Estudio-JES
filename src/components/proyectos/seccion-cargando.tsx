import { FilasEsqueleto } from "@/components/layout/esqueletos";

/**
 * Lo que se ve si se abre una sección del proyecto antes de que terminen de
 * llegar sus datos. Las secciones van en un Suspense cada una (ver la página
 * del proyecto) para que la portada no las espere.
 */
export function SeccionCargando() {
  return (
    <div role="status" aria-label="Cargando sección">
      <FilasEsqueleto filas={6} />
    </div>
  );
}
