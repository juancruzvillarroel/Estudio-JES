"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Mic, Square, X } from "lucide-react";
import { guardarMinutaPorAudio } from "@/actions/minutas";
import { cn } from "@/lib/utils";

/** Corte de la grabación: con más, el audio no entra en la Server Action. */
const MAX_SEGUNDOS = 10 * 60;

type Estado = "quieta" | "grabando" | "enviando";

/**
 * La burbuja del micrófono, fija en la esquina de todas las pantallas. Es la
 * forma rápida de cargar una minuta: se toca, se habla ("estoy saliendo de
 * Argerich, ya terminaron…"), se vuelve a tocar y listo. No pide obra, título
 * ni nada: la IA reconoce la obra en lo que se dijo, arma el punteo y lo
 * guarda en Minutas con la fecha de hoy.
 *
 * Vive en el layout, así que sigue grabando aunque se cambie de pantalla
 * mientras se habla.
 *
 * Usa MediaRecorder del navegador, que en Android graba webm/opus y en iPhone
 * mp4/aac; los dos los entiende la IA. Se graba a 24 kbps: para voz sobra, y
 * así 10 minutos pesan unos 2 MB y entran holgados en el límite de 4 MB de las
 * Server Actions.
 */
export function BurbujaMicrofono() {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>("quieta");
  const [segundos, setSegundos] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  // Si se cancela, `onstop` igual se dispara: esta marca evita mandar el audio.
  const canceladoRef = useRef(false);

  // Reloj de la grabación y corte automático a los 10 minutos.
  useEffect(() => {
    if (estado !== "grabando") return;
    const intervalo = setInterval(() => {
      setSegundos((s) => {
        if (s + 1 >= MAX_SEGUNDOS) recorderRef.current?.stop();
        return s + 1;
      });
    }, 1000);
    return () => clearInterval(intervalo);
  }, [estado]);

  // Si se cierra la sesión o se sale de la app grabando, se suelta el micrófono.
  useEffect(() => () => recorderRef.current?.stream.getTracks().forEach((t) => t.stop()), []);

  async function empezar() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error("Este navegador no permite grabar audio.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      toast.error("No hay permiso para usar el micrófono. Habilitalo en el navegador para grabar.");
      return;
    }
    const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((t) =>
      MediaRecorder.isTypeSupported(t)
    );
    const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 24_000 });
    const partes: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) partes.push(e.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      recorderRef.current = null;
      if (canceladoRef.current) {
        setEstado("quieta");
        return;
      }
      const tipo = recorder.mimeType || mimeType || "audio/webm";
      enviar(new Blob(partes, { type: tipo }));
    };
    canceladoRef.current = false;
    recorderRef.current = recorder;
    recorder.start();
    setSegundos(0);
    setEstado("grabando");
  }

  function terminar() {
    recorderRef.current?.stop();
  }

  function cancelar() {
    canceladoRef.current = true;
    recorderRef.current?.stop();
    toast("Grabación descartada.");
  }

  async function enviar(audio: Blob) {
    // Menos de un segundo es casi siempre un toque sin querer.
    if (audio.size < 2000) {
      setEstado("quieta");
      toast("El audio quedó vacío, no se guardó nada.");
      return;
    }
    setEstado("enviando");
    const extension = audio.type.includes("mp4") ? "m4a" : audio.type.includes("ogg") ? "ogg" : "webm";
    const form = new FormData();
    form.set("audio", new File([audio], `minuta.${extension}`, { type: audio.type }));

    try {
      const r = await guardarMinutaPorAudio(form);
      if (!r.success) {
        toast.error(r.error);
        return;
      }
      const verMinutas = { label: "Ver", onClick: () => router.push("/minutas") };
      if (r.aviso) {
        toast.warning(r.aviso, { action: verMinutas, duration: 8000 });
      } else {
        const n = r.item.puntos.length;
        toast.success(
          `Guardado en ${r.item.proyectoNombre}: ${n} ${n === 1 ? "punto" : "puntos"}.`,
          { action: verMinutas }
        );
      }
      router.refresh();
    } catch {
      toast.error("No se pudo mandar el audio. Revisá la conexión y probá de nuevo.");
    } finally {
      setEstado("quieta");
    }
  }

  const reloj = `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`;

  return (
    // `print:hidden` para que no salga en los informes impresos. El `bottom`
    // suma el borde seguro del iPhone para no quedar debajo de la barra de gestos.
    <div className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 flex items-center gap-2 print:hidden md:right-6 md:bottom-6">
      {estado === "grabando" && (
        <>
          <button
            type="button"
            onClick={cancelar}
            aria-label="Descartar la grabación"
            className="flex h-10 w-10 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-md"
          >
            <X className="h-4 w-4" />
          </button>
          <span className="rounded-full bg-background px-3 py-1.5 text-sm font-medium tabular-nums shadow-md">
            {reloj}
          </span>
        </>
      )}
      <button
        type="button"
        disabled={estado === "enviando"}
        onClick={estado === "grabando" ? terminar : empezar}
        aria-label={
          estado === "grabando"
            ? "Terminar y guardar la minuta"
            : estado === "enviando"
              ? "Guardando la minuta"
              : "Grabar una minuta"
        }
        className={cn(
          "flex h-14 w-14 items-center justify-center rounded-full shadow-lg transition-transform active:scale-95 disabled:opacity-80",
          estado === "grabando"
            ? "animate-pulse bg-destructive text-white"
            : "bg-foreground text-background hover:scale-105"
        )}
      >
        {estado === "grabando" ? (
          <Square className="h-5 w-5 fill-current" />
        ) : estado === "enviando" ? (
          <Loader2 className="h-6 w-6 animate-spin" />
        ) : (
          <Mic className="h-6 w-6" />
        )}
      </button>
    </div>
  );
}
