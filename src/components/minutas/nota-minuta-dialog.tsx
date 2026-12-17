"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { crearNotaMinuta } from "@/actions/minutas";
import { CATEGORIAS_MINUTA, type CategoriaMinuta, type MinutaOpcion } from "@/lib/minutas";
import { cn } from "@/lib/utils";

const SELECT =
  "h-10 w-full rounded-lg border border-input bg-background px-2.5 text-base md:text-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

/**
 * La carga manual de una minuta. A diferencia de la burbuja del micrófono,
 * acá sí se elige la obra, la fecha (hoy por defecto) y la categoría, para
 * poder llevar la cuenta de las decisiones de obra y de proyecto.
 *
 * Cada renglón del texto queda como un punto del punteo.
 */
export function NotaMinutaDialog({
  open,
  onOpenChange,
  obras,
  obraFija,
  hoy,
  onGuardada,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  obras: { id: string; nombre: string }[];
  /** Desde la sección de una obra, la obra ya viene elegida y no se cambia. */
  obraFija?: string;
  /** "AAAA-MM-DD" en hora de Argentina, calculado en el servidor. */
  hoy: string;
  onGuardada: (minuta: MinutaOpcion) => void;
}) {
  const [proyectoId, setProyectoId] = useState(obraFija ?? "");
  const [fecha, setFecha] = useState(hoy);
  const [categoria, setCategoria] = useState<CategoriaMinuta>("OBRA");
  const [texto, setTexto] = useState("");
  const [guardando, startGuardar] = useTransition();

  function limpiar() {
    setProyectoId(obraFija ?? "");
    setFecha(hoy);
    setCategoria("OBRA");
    setTexto("");
  }

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    startGuardar(async () => {
      const r = await crearNotaMinuta({ proyectoId, fecha, categoria, texto });
      if (!r.success) {
        toast.error(r.error);
        return;
      }
      toast.success("Nota guardada.");
      onGuardada(r.item);
      limpiar();
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Nueva nota</DialogTitle>
        </DialogHeader>
        <form onSubmit={guardar} className="flex flex-col gap-4">
          {!obraFija && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="nota-obra">Obra</Label>
              <select
                id="nota-obra"
                value={proyectoId}
                onChange={(e) => setProyectoId(e.target.value)}
                className={SELECT}
                required
              >
                <option value="" disabled>
                  Elegí la obra
                </option>
                {obras.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="nota-fecha">Fecha</Label>
            <Input
              id="nota-fecha"
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value || hoy)}
              className="h-10 w-auto"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Es…</Label>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIAS_MINUTA.map((c) => (
                <button
                  key={c.clave}
                  type="button"
                  onClick={() => setCategoria(c.clave)}
                  aria-pressed={categoria === c.clave}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                    categoria === c.clave ? c.clase : "text-muted-foreground hover:bg-muted"
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="nota-texto">Nota</Label>
            <Textarea
              id="nota-texto"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder={"Un punto por renglón. Ej.:\nSe cambia el porcelanato del baño por uno de 60x60\nEl cliente aprueba el color gris de la fachada"}
              className="min-h-32"
              required
            />
          </div>

          <Button type="submit" className="h-11 text-base" disabled={guardando}>
            {guardando && <Loader2 className="animate-spin" />}
            Guardar nota
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
