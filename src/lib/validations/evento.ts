import * as z from "zod";

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export const EventoSchema = z
  .object({
    titulo: z.string().trim().min(1, "Ingresá un título para el evento"),
    tipo: z.enum([
      "REUNION",
      "HORMIGONADO",
      "ENTREGA_MATERIALES",
      "INSPECCION",
      "VACACIONES",
      "OTRO",
    ]),
    // Día y horas tal como se escriben en Buenos Aires; la acción los pasa a
    // instantes con aInstante (src/lib/calendario.ts).
    dia: z.string().regex(DIA, "Elegí una fecha"),
    // Último día, solo para los de todo el día que ocupan varios (vacaciones).
    // Vacío o igual a `dia` = un solo día.
    diaFin: z.string().optional(),
    todoElDia: z.boolean().default(false),
    horaInicio: z.string().optional(),
    horaFin: z.string().optional(),
    // Cadena vacía = sin obra, que es lo que devuelve el <Select> en blanco.
    proyectoId: z.string().optional(),
    participanteIds: z.array(z.string()).default([]),
  })
  .superRefine((datos, ctx) => {
    if (datos.tipo === "VACACIONES" && !datos.todoElDia) {
      ctx.addIssue({ code: "custom", message: "Las vacaciones son de días enteros" });
      return;
    }
    if (datos.todoElDia) {
      if (datos.diaFin) {
        if (!DIA.test(datos.diaFin)) {
          ctx.addIssue({ code: "custom", message: "La fecha de fin no es válida" });
        } else if (datos.diaFin < datos.dia) {
          ctx.addIssue({ code: "custom", message: "La fecha de fin no puede ser antes del inicio" });
        }
      }
      return;
    }
    if (!datos.horaInicio || !HORA.test(datos.horaInicio)) {
      ctx.addIssue({ code: "custom", message: "Indicá la hora de inicio o marcá todo el día" });
      return;
    }
    if (datos.horaFin) {
      if (!HORA.test(datos.horaFin)) {
        ctx.addIssue({ code: "custom", message: "La hora de fin no es válida" });
      } else if (datos.horaFin <= datos.horaInicio) {
        ctx.addIssue({ code: "custom", message: "La hora de fin tiene que ser después del inicio" });
      }
    }
  });

export type EventoInput = z.input<typeof EventoSchema>;
