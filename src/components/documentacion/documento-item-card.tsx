"use client";

import { useOptimistic, useState, useTransition } from "react";
import { ListPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DeleteButton } from "@/components/ui/delete-button";
import {
  actualizarEstadoDocumento,
  eliminarTipoDocumento,
  renombrarTipoDocumento,
} from "@/actions/documentos";
import { cn } from "@/lib/utils";
import { colorEstadoDocumento, type EstadoTarea, type OpcionSimple } from "@/lib/tareas";
import { TareaDialog } from "@/components/tareas/tarea-dialog";
import { BotonRenombrar, RenombrarFila } from "./renombrar-fila";

const COLOR_PUNTO: Record<ReturnType<typeof colorEstadoDocumento>, string> = {
  rojo: "bg-error",
  amarillo: "bg-warning",
  verde: "bg-success",
};

/** Lo que cuenta de la tarea activa para decidir el color y el texto del punto. */
type TareaActiva = { id: string; estado: EstadoTarea; aCorregir: boolean; titulo: string };

// El tilde es un momento, no una fecha de calendario: se muestra en la hora de
// Buenos Aires para que uno hecho a la noche no aparezca al día siguiente, y
// con la zona fija para que el servidor y el navegador escriban lo mismo.
const FECHA_TILDE = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const ESTADO_TAREA_LABEL: Record<EstadoTarea, string> = {
  PENDIENTE: "Pendiente",
  EN_REVISION: "En revisión",
  COMPLETADA: "Completada",
};

export function DocumentoItemCard({
  proyectoId,
  tipoId,
  nombre,
  descripcion,
  estado,
  tildadoPorNombre,
  tildadoEl,
  tareaActiva,
  compartido,
  dragHandle,
  tituloTareaInicial,
  rubros,
  usuarios,
}: {
  proyectoId: string;
  tipoId: string;
  nombre: string;
  descripcion: string | null;
  estado: "PENDIENTE" | "PRESENTADO";
  /** Nombre de quien lo tildó y cuándo (ISO); null si no hay registro. */
  tildadoPorNombre: string | null;
  tildadoEl: string | null;
  /** La tarea sin completar vinculada a este plano, si tiene una. */
  tareaActiva: TareaActiva | null;
  /** Si viene del catálogo global, para avisar que al renombrarlo se despega. */
  compartido?: boolean;
  dragHandle?: React.ReactNode;
  /** Título con el que arranca la tarea del botón "Nueva tarea": categoría - subsección - nivel... */
  tituloTareaInicial: string;
  rubros: OpcionSimple[];
  usuarios: OpcionSimple[];
}) {
  const [pending, startTransition] = useTransition();
  const [editando, setEditando] = useState(false);
  // La cajita cambia al instante y vuelve sola a lo que diga el servidor
  // cuando termina la acción (o si falla).
  const [estadoVisible, setEstadoOptimista] = useOptimistic(estado);
  const tildado = estadoVisible === "PRESENTADO";

  const handleToggle = (marcar: boolean) => {
    startTransition(async () => {
      setEstadoOptimista(marcar ? "PRESENTADO" : "PENDIENTE");
      const resultado = await actualizarEstadoDocumento(proyectoId, tipoId, marcar);
      if (!resultado.success) toast.error(resultado.error);
    });
  };

  const color = colorEstadoDocumento(estadoVisible, tareaActiva);
  const descripcionPunto = tareaActiva
    ? `Tarea ${ESTADO_TAREA_LABEL[tareaActiva.estado]}${tareaActiva.aCorregir ? " (a corregir)" : ""}: "${tareaActiva.titulo}"`
    : "";
  // Con una tarea abierta el tilde lo maneja ella (completarla tilda el plano,
  // reabrirla lo destilda; ver sincronizarDocumentoVinculado): tildarlo a mano
  // dejaría el plano diciendo una cosa y la tarea otra.
  const tituloCajita = tareaActiva
    ? "Se tilda solo al completar la tarea vinculada"
    : tildado
      ? `Destildar "${nombre}"`
      : `Tildar "${nombre}"`;

  // Quién lo tildó solo se sabe de lo que se tildó después de que existiera el
  // registro; en los tildes viejos no se muestra nada en vez de inventar. Mientras
  // la acción viaja, el nombre del servidor todavía no llegó, así que se espera.
  const autorTilde =
    tildado && estado === "PRESENTADO" && tildadoPorNombre
      ? `Tildado por ${tildadoPorNombre}${tildadoEl ? ` el ${FECHA_TILDE.format(new Date(tildadoEl))}` : ""}`
      : null;

  if (editando) {
    return (
      <div className="rounded-md border">
        <RenombrarFila
          inicial={nombre}
          aviso={
            compartido
              ? "Viene del listado compartido: al renombrarlo queda una copia propia de esta obra y las demás no se enteran."
              : undefined
          }
          onGuardar={(valor) => renombrarTipoDocumento(proyectoId, tipoId, valor)}
          onCancelar={() => setEditando(false)}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-md border p-2.5 transition-colors",
        tildado && "border-success/30 bg-success-bg"
      )}
    >
      {dragHandle}
      <Checkbox
        checked={tildado}
        disabled={pending || !!tareaActiva}
        onCheckedChange={(checked) => handleToggle(checked === true)}
        aria-label={tituloCajita}
        title={tituloCajita}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{nombre}</p>
        {descripcion && <p className="truncate text-xs text-muted-foreground">{descripcion}</p>}
        {autorTilde && <p className="truncate text-xs text-success">{autorTilde}</p>}
      </div>
      {/* Mientras el plano tenga una tarea sin completar no se puede crear
          otra: el punto de abajo ya cuenta en qué quedó esa, y una segunda
          dejaría la ambigüedad de cuál manda el color. */}
      {!tareaActiva && (
        <TareaDialog
          proyectoId={proyectoId}
          rubros={rubros}
          usuarios={usuarios}
          tituloInicial={tituloTareaInicial}
          documentoTipoId={tipoId}
          onSaved={(tarea) => toast.success(`Tarea creada: "${tarea.titulo}"`)}
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Crear tarea para "${nombre}"`}
              title={`Crear tarea para "${nombre}"`}
            >
              <ListPlus className="h-3.5 w-3.5" />
            </Button>
          }
        />
      )}
      <BotonRenombrar nombre={nombre} onClick={() => setEditando(true)} />
      <DeleteButton
        iconOnly
        action={() => eliminarTipoDocumento(proyectoId, tipoId)}
        confirmMessage={`¿Eliminar "${nombre}" del listado de documentos?`}
      />
      {/* El tilde pasó a la cajita de la izquierda. El punto queda solo para
          los planos con una tarea abierta, donde cuenta en qué anda esa tarea
          (ver colorEstadoDocumento); sin tarea repetiría lo que ya dice la
          cajita. */}
      {tareaActiva && (
        <span
          role="img"
          title={descripcionPunto}
          aria-label={descripcionPunto}
          className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-full", COLOR_PUNTO[color])}
        />
      )}
    </div>
  );
}
