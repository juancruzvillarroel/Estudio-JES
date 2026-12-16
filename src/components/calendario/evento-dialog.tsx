"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DeleteButton } from "@/components/ui/delete-button";
import { actualizarEvento, crearEvento, eliminarEvento } from "@/actions/calendario";
import { cn } from "@/lib/utils";
import {
  TIPOS_EVENTO,
  TIPOS_SIN_HORA,
  claveDia,
  horaDe,
  type EventoOpcion,
  type TipoEvento,
} from "@/lib/calendario";

type Opcion = { id: string; nombre: string };

const SIN_OBRA = "";

/**
 * Alta y edición de un evento. Lo abre el calendario (clic en un día o en un
 * evento) y el botón "Nuevo evento", así que el abierto/cerrado lo maneja quien
 * lo usa y no un trigger propio.
 */
export function EventoDialog({
  open,
  onOpenChange,
  evento,
  diaInicial,
  proyectos,
  usuarios,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Si viene, se edita; si no, se crea. */
  evento?: EventoOpcion | null;
  /** Día con el que arranca un evento nuevo (el que se clickeó en la grilla). */
  diaInicial: string;
  proyectos: Opcion[];
  usuarios: Opcion[];
}) {
  // El formulario se monta de nuevo cada vez que se abre (key), así arranca
  // siempre con los datos del evento o del día elegido, sin arrastrar lo que
  // quedó escrito la vez anterior.
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{evento ? "Editar evento" : "Nuevo evento"}</DialogTitle>
        </DialogHeader>
        {open && (
          <FormularioEvento
            key={evento?.id ?? diaInicial}
            evento={evento ?? null}
            diaInicial={diaInicial}
            proyectos={proyectos}
            usuarios={usuarios}
            onListo={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function FormularioEvento({
  evento,
  diaInicial,
  proyectos,
  usuarios,
  onListo,
}: {
  evento: EventoOpcion | null;
  diaInicial: string;
  proyectos: Opcion[];
  usuarios: Opcion[];
  onListo: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  const [titulo, setTitulo] = useState(evento?.titulo ?? "");
  const [tipo, setTipo] = useState<TipoEvento>(evento?.tipo ?? "REUNION");
  const [dia, setDia] = useState(evento ? claveDia(evento.inicio) : diaInicial);
  const [todoElDia, setTodoElDia] = useState(evento?.todoElDia ?? false);
  // Último día de un evento de varios días. Vacío = uno solo.
  const [diaFin, setDiaFin] = useState(
    evento?.todoElDia && evento.fin ? claveDia(evento.fin) : ""
  );
  const sinHora = TIPOS_SIN_HORA.includes(tipo);
  const esTodoElDia = sinHora || todoElDia;

  // Elegir vacaciones lo pasa a días enteros: no tienen hora.
  const elegirTipo = (nuevo: TipoEvento) => {
    setTipo(nuevo);
    if (TIPOS_SIN_HORA.includes(nuevo)) setTodoElDia(true);
  };
  const [horaInicio, setHoraInicio] = useState(
    evento && !evento.todoElDia ? horaDe(evento.inicio) : "09:00"
  );
  const [horaFin, setHoraFin] = useState(
    evento?.fin && !evento.todoElDia ? horaDe(evento.fin) : ""
  );
  const [proyectoId, setProyectoId] = useState(evento?.proyectoId ?? SIN_OBRA);
  const [participantes, setParticipantes] = useState<string[]>(
    () => evento?.participantes.map((p) => p.id) ?? []
  );

  const proyectoItems = Object.fromEntries([
    [SIN_OBRA, "Sin obra"],
    ...proyectos.map((p) => [p.id, p.nombre]),
  ]);

  const toggleParticipante = (id: string) =>
    setParticipantes((prev) => (prev.includes(id) ? prev.filter((u) => u !== id) : [...prev, id]));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    startTransition(async () => {
      const datos = {
        titulo,
        tipo,
        dia,
        diaFin: esTodoElDia && diaFin ? diaFin : undefined,
        todoElDia: esTodoElDia,
        horaInicio: esTodoElDia ? undefined : horaInicio,
        horaFin: esTodoElDia || !horaFin ? undefined : horaFin,
        proyectoId: proyectoId || undefined,
        participanteIds: participantes,
      };
      const resultado = evento
        ? await actualizarEvento(evento.id, datos)
        : await crearEvento(datos);
      if (!resultado.success) {
        setError(resultado.error);
        return;
      }
      toast.success(evento ? "Evento actualizado" : "Evento agendado");
      onListo();
    });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="eventoTitulo">Título</Label>
        <Input
          id="eventoTitulo"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          placeholder="Ej. Llenado de losa 3er piso"
          autoFocus
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label>Tipo</Label>
        <div className="flex flex-wrap gap-1.5">
          {TIPOS_EVENTO.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => elegirTipo(t.value)}
              aria-pressed={tipo === t.value}
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
                tipo === t.value
                  ? cn(t.pastilla, "border-transparent font-medium")
                  : "text-muted-foreground hover:bg-muted"
              )}
            >
              <span className={cn("h-2 w-2 rounded-full", t.punto)} />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {!sinHora && (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={todoElDia} onCheckedChange={(c) => setTodoElDia(c === true)} />
          Todo el día
        </label>
      )}

      {/* De todo el día puede ocupar varios: ahí la fecha pasa a ser un
          rango. Con hora, es un solo día. */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="eventoDia">{esTodoElDia ? "Desde el día" : "Fecha"}</Label>
          <Input id="eventoDia" type="date" value={dia} onChange={(e) => setDia(e.target.value)} />
        </div>
        {esTodoElDia && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="eventoDiaFin">{sinHora ? "Hasta el día" : "Hasta el día (opcional)"}</Label>
            <Input
              id="eventoDiaFin"
              type="date"
              value={diaFin}
              min={dia}
              onChange={(e) => setDiaFin(e.target.value)}
            />
          </div>
        )}
      </div>

      {!esTodoElDia && (
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="eventoDesde">Desde</Label>
            <Input
              id="eventoDesde"
              type="time"
              value={horaInicio}
              onChange={(e) => setHoraInicio(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="eventoHasta">Hasta (opcional)</Label>
            <Input
              id="eventoHasta"
              type="time"
              value={horaFin}
              onChange={(e) => setHoraFin(e.target.value)}
            />
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor="eventoObra">Obra</Label>
        <Select
          value={proyectoId}
          onValueChange={(v) => setProyectoId(v ?? SIN_OBRA)}
          items={proyectoItems}
        >
          <SelectTrigger id="eventoObra" className="w-full">
            <SelectValue placeholder="Sin obra" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SIN_OBRA}>Sin obra</SelectItem>
            {proyectos.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.nombre}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-2">
        <Label>{tipo === "VACACIONES" ? "Quién se va" : "Participantes"}</Label>
        <div className="grid gap-1 rounded-md border p-2 sm:grid-cols-2">
          {usuarios.map((u) => (
            <label
              key={u.id}
              className="flex cursor-default items-center gap-2 rounded-md px-1.5 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground"
            >
              <Checkbox
                checked={participantes.includes(u.id)}
                onCheckedChange={() => toggleParticipante(u.id)}
              />
              <span className="min-w-0 truncate">{u.nombre}</span>
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {tipo === "VACACIONES"
            ? "Las vacaciones se le avisan a todo el equipo, para que sepan quién no está."
            : participantes.length === 0
              ? "Sin participantes elegidos, el evento es de todo el equipo y el aviso les llega a todos."
              : "El aviso les llega solo a los participantes elegidos."}
        </p>
      </div>

      {evento && (
        <p className="text-xs text-muted-foreground">
          Lo agendó {evento.creadoPorNombre}.
        </p>
      )}

      {error && <p className="text-sm text-error">{error}</p>}

      <div className="flex items-center justify-between gap-2">
        {evento ? (
          <DeleteButton
            action={() => eliminarEvento(evento.id)}
            confirmMessage={`¿Eliminar "${evento.titulo}"? Si todavía no pasó, se les avisa a los participantes.`}
            onDeleted={() => {
              toast.success("Evento eliminado");
              onListo();
            }}
          />
        ) : (
          <div />
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "Guardando..." : "Guardar"}
        </Button>
      </div>
    </form>
  );
}
