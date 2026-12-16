/**
 * Los datos que acompañan a un cambio de estado de un plano de Documentación.
 *
 * Al tildarlo queda registrado quién y cuándo, para que el listado muestre
 * quién lo hizo sin tener que armarle una tarea. Al destildarlo se borra: un
 * tilde que ya no está no tiene autor.
 *
 * Vive acá y no en actions/documentos.ts porque lo usan también las tareas
 * (completar la tarea vinculada tilda el plano), y todo lo que se exporta de un
 * archivo "use server" queda publicado como acción que se puede llamar desde
 * el navegador.
 */
export function datosTilde(presentado: boolean, userId: string) {
  return presentado
    ? { estado: "PRESENTADO" as const, tildadoPorId: userId, tildadoEl: new Date() }
    : { estado: "PENDIENTE" as const, tildadoPorId: null, tildadoEl: null };
}
