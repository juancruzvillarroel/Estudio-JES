"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  Check,
  Loader2,
  Mic,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { guardarMinuta, procesarMinuta } from "@/actions/minutas";
import { TIPOS_PUNTO, formatDiaMinuta, infoTipoPunto, type TipoPunto } from "@/lib/minutas";
import { cn } from "@/lib/utils";

type Obra = { id: string; nombre: string };
type PuntoEditable = { clave: string; tipo: TipoPunto; texto: string };

/** Corte de la grabación: con más, el audio no entra en la Server Action. */
const MAX_SEGUNDOS = 10 * 60;

/**
 * Asistente para cargar una minuta de obra, pensado para usarse parado en la
 * vereda con el celular en la mano. Tres pasos:
 *
 *   1. ¿De qué obra? — botones grandes, uno por obra activa.
 *   2. Contame — grabar un audio, escribir (o dictar con el micrófono del
 *      teclado), o las dos cosas.
 *   3. Revisá — la IA propone título y puntos; se corrigen, se agregan o se
 *      sacan, y recién ahí se guarda.
 *
 * Nada se guarda en la base hasta el último paso: si la IA entendió mal, se
 * corrige antes de que quede registrado.
 */
export function AsistenteMinuta({
  obras,
  obraInicial,
  hoy,
}: {
  obras: Obra[];
  /** Cuando se entra desde la portada de una obra, ya viene elegida. */
  obraInicial: string | null;
  /** "AAAA-MM-DD" en hora de Argentina, calculado en el servidor. */
  hoy: string;
}) {
  const router = useRouter();
  const [obraId, setObraId] = useState<string | null>(
    obraInicial && obras.some((o) => o.id === obraInicial) ? obraInicial : null
  );
  const [fecha, setFecha] = useState(hoy);
  const [texto, setTexto] = useState("");
  const [audio, setAudio] = useState<Blob | null>(null);
  const [procesando, startProcesar] = useTransition();
  const [guardando, startGuardar] = useTransition();

  // Paso 3: lo que propuso la IA (o lo que se carga a mano).
  const [revision, setRevision] = useState<{
    titulo: string;
    puntos: PuntoEditable[];
    textoOriginal: string | null;
    audioUrl: string | null;
  } | null>(null);

  const obra = obras.find((o) => o.id === obraId) ?? null;

  function procesar() {
    if (!obraId) return;
    const form = new FormData();
    form.set("proyectoId", obraId);
    form.set("fecha", fecha);
    form.set("texto", texto);
    if (audio) {
      const extension = audio.type.includes("mp4") ? "m4a" : audio.type.includes("ogg") ? "ogg" : "webm";
      form.set("audio", new File([audio], `minuta.${extension}`, { type: audio.type }));
    }

    startProcesar(async () => {
      const r = await procesarMinuta(form);
      if (r.success) {
        setRevision({
          titulo: r.ordenada.titulo,
          puntos: r.ordenada.puntos.map((p) => ({ ...p, clave: crypto.randomUUID() })),
          textoOriginal: r.texto,
          audioUrl: r.audioUrl,
        });
        if (r.aviso) toast.warning(r.aviso);
        else if (r.ordenada.puntos.length === 0) {
          toast.info("No encontré nada para anotar. Podés cargar los puntos a mano.");
        }
        return;
      }
      toast.error(r.error);
      // Si se llegó a transcribir, se pasa igual a la revisión con el texto a
      // la vista, para no obligar a grabar de nuevo.
      if (r.texto || r.audioUrl) {
        setRevision({
          titulo: "",
          puntos: [{ clave: crypto.randomUUID(), tipo: "AVANCE", texto: "" }],
          textoOriginal: r.texto ?? null,
          audioUrl: r.audioUrl ?? null,
        });
      }
    });
  }

  /** Saltear la IA: pasa directo a cargar los puntos a mano. */
  function cargarAMano() {
    setRevision({
      titulo: "",
      puntos: texto.trim()
        ? texto
            .split(/\n+/)
            .map((t) => t.replace(/^[-•*]\s*/, "").trim())
            .filter(Boolean)
            .map((t) => ({ clave: crypto.randomUUID(), tipo: "NOTA" as const, texto: t }))
        : [{ clave: crypto.randomUUID(), tipo: "AVANCE", texto: "" }],
      textoOriginal: texto.trim() || null,
      audioUrl: null,
    });
  }

  function guardar() {
    if (!obraId || !revision) return;
    startGuardar(async () => {
      const r = await guardarMinuta({
        proyectoId: obraId,
        fecha,
        titulo: revision.titulo,
        textoOriginal: revision.textoOriginal,
        audioUrl: revision.audioUrl,
        puntos: revision.puntos.map(({ tipo, texto }) => ({ tipo, texto })),
      });
      if (!r.success) {
        toast.error(r.error);
        return;
      }
      toast.success(`Minuta guardada en ${obra?.nombre}`);
      router.push(`/minutas?obra=${obraId}`);
    });
  }

  // ---- Paso 1: obra -------------------------------------------------------
  if (!obra) {
    return (
      <Paso numero={1} titulo="¿De qué obra es la minuta?">
        {obras.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay obras activas cargadas.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {obras.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setObraId(o.id)}
                className="rounded-xl border bg-background px-4 py-4 text-left text-base font-medium transition-colors hover:border-foreground/30 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                {o.nombre}
              </button>
            ))}
          </div>
        )}
      </Paso>
    );
  }

  // ---- Paso 3: revisión ---------------------------------------------------
  if (revision) {
    const actualizarPunto = (clave: string, cambios: Partial<PuntoEditable>) =>
      setRevision({
        ...revision,
        puntos: revision.puntos.map((p) => (p.clave === clave ? { ...p, ...cambios } : p)),
      });

    return (
      <Paso
        numero={3}
        titulo="Revisá la minuta"
        obra={obra.nombre}
        onVolver={() => setRevision(null)}
        volverLabel="Volver a contar"
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="titulo-minuta">Título</Label>
          <Input
            id="titulo-minuta"
            value={revision.titulo}
            onChange={(e) => setRevision({ ...revision, titulo: e.target.value })}
            placeholder="Ej.: Hormigonado de la losa del 3er piso"
            className="h-10"
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label>Puntos</Label>
          {revision.puntos.map((p) => (
            <div key={p.clave} className="flex flex-col gap-2 rounded-xl border p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {TIPOS_PUNTO.map((t) => (
                  <button
                    key={t.clave}
                    type="button"
                    onClick={() => actualizarPunto(p.clave, { tipo: t.clave })}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                      p.tipo === t.clave ? t.clase : "border-transparent text-muted-foreground hover:bg-muted"
                    )}
                  >
                    {t.label}
                  </button>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="ml-auto"
                  aria-label="Sacar este punto"
                  onClick={() =>
                    setRevision({ ...revision, puntos: revision.puntos.filter((x) => x.clave !== p.clave) })
                  }
                >
                  <Trash2 />
                </Button>
              </div>
              <Textarea
                value={p.texto}
                onChange={(e) => actualizarPunto(p.clave, { texto: e.target.value })}
                placeholder="Qué pasó, qué se decidió o qué falta"
                className="min-h-10"
              />
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            className="h-10 self-start"
            onClick={() =>
              setRevision({
                ...revision,
                puntos: [...revision.puntos, { clave: crypto.randomUUID(), tipo: "PENDIENTE", texto: "" }],
              })
            }
          >
            <Plus />
            Agregar punto
          </Button>
        </div>

        {(revision.textoOriginal || revision.audioUrl) && (
          <details className="rounded-xl border bg-muted/40 p-3 text-sm">
            <summary className="cursor-pointer font-medium">Lo que contaste</summary>
            {revision.audioUrl && <audio controls src={revision.audioUrl} className="mt-3 w-full" />}
            {revision.textoOriginal && (
              <p className="mt-3 whitespace-pre-wrap text-muted-foreground">{revision.textoOriginal}</p>
            )}
          </details>
        )}

        {/* La fecha va arriba del botón y no adentro: escrita entera
            ("jueves 17 de diciembre de 2026") no entra en el ancho de un
            celular y el botón no corta renglón. */}
        <div className="flex flex-col gap-1.5">
          <p className="text-center text-xs text-muted-foreground first-letter:uppercase">
            Visita del {formatDiaMinuta(fecha)}
          </p>
          <Button type="button" className="h-12 text-base" disabled={guardando} onClick={guardar}>
            {guardando ? <Loader2 className="animate-spin" /> : <Check />}
            Guardar minuta
          </Button>
        </div>
      </Paso>
    );
  }

  // ---- Paso 2: contar -----------------------------------------------------
  const hayAlgo = Boolean(audio) || texto.trim().length > 0;
  return (
    <Paso
      numero={2}
      titulo="Contame qué pasó en la obra"
      obra={obra.nombre}
      onVolver={obraInicial ? undefined : () => setObraId(null)}
      volverLabel="Cambiar obra"
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="fecha-minuta">Día de la visita</Label>
        <Input
          id="fecha-minuta"
          type="date"
          value={fecha}
          max={hoy}
          onChange={(e) => setFecha(e.target.value || hoy)}
          className="h-10 w-auto"
        />
      </div>

      <Grabadora audio={audio} onAudio={setAudio} deshabilitada={procesando} />

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="texto-minuta">{audio ? "¿Algo más para agregar?" : "O escribilo"}</Label>
        <Textarea
          id="texto-minuta"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Ej.: Se terminó de hormigonar la losa del 3er piso. Se decidió cambiar el porcelanato del baño. Falta pedir el plano de carpinterías."
          className="min-h-28"
          disabled={procesando}
        />
        <p className="text-xs text-muted-foreground">
          Tip: con el micrófono del teclado del celular podés dictar en vez de escribir.
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          type="button"
          className="h-12 flex-1 text-base"
          disabled={!hayAlgo || procesando}
          onClick={procesar}
        >
          {procesando ? <Loader2 className="animate-spin" /> : <Sparkles />}
          {procesando ? (audio ? "Escuchando y ordenando…" : "Ordenando…") : "Ordenar en puntos"}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-12"
          disabled={procesando || Boolean(audio)}
          onClick={cargarAMano}
        >
          Cargar a mano
        </Button>
      </div>
    </Paso>
  );
}

function Paso({
  numero,
  titulo,
  obra,
  onVolver,
  volverLabel,
  children,
}: {
  numero: number;
  titulo: string;
  obra?: string;
  onVolver?: () => void;
  volverLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        {onVolver && (
          <Button type="button" variant="ghost" size="sm" className="self-start" onClick={onVolver}>
            <ArrowLeft />
            {volverLabel}
          </Button>
        )}
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Paso {numero} de 3{obra ? ` · ${obra}` : ""}
        </p>
        <h2 className="text-xl font-semibold tracking-tight">{titulo}</h2>
      </div>
      {children}
    </div>
  );
}

/**
 * Botón grande de grabar. Usa MediaRecorder del navegador, que en Android
 * graba webm/opus y en iPhone mp4/aac; los dos los acepta la transcripción.
 *
 * Se graba a 24 kbps: para voz sobra, y así 10 minutos pesan unos 2 MB y
 * entran holgados en el límite de 4 MB de las Server Actions.
 */
function Grabadora({
  audio,
  onAudio,
  deshabilitada,
}: {
  audio: Blob | null;
  onAudio: (audio: Blob | null) => void;
  deshabilitada: boolean;
}) {
  const [grabando, setGrabando] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const [urlAudio, setUrlAudio] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);

  // La URL del reproductor se arma al terminar de grabar (en `onstop`) y se
  // libera al borrar el audio o al salir de la pantalla.
  // El ref guarda la misma URL para poder liberarla al desmontar.
  const urlRef = useRef<string | null>(null);
  useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
  }, []);

  function borrar() {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setUrlAudio(null);
    onAudio(null);
  }

  // Reloj de la grabación y corte automático a los 10 minutos.
  useEffect(() => {
    if (!grabando) return;
    const intervalo = setInterval(() => {
      setSegundos((s) => {
        if (s + 1 >= MAX_SEGUNDOS) recorderRef.current?.stop();
        return s + 1;
      });
    }, 1000);
    return () => clearInterval(intervalo);
  }, [grabando]);

  // Si se sale de la pantalla grabando, se suelta el micrófono.
  useEffect(() => () => recorderRef.current?.stream.getTracks().forEach((t) => t.stop()), []);

  async function empezar() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error("Este navegador no permite grabar audio. Escribilo o dictalo con el teclado.");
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
    recorder.ondataavailable = (e) => e.data.size > 0 && partes.push(e.data);
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      setGrabando(false);
      const blob = new Blob(partes, { type: recorder.mimeType || mimeType || "audio/webm" });
      urlRef.current = URL.createObjectURL(blob);
      setUrlAudio(urlRef.current);
      onAudio(blob);
    };
    recorderRef.current = recorder;
    recorder.start();
    setSegundos(0);
    setGrabando(true);
  }

  const reloj = `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`;

  if (audio && urlAudio && !grabando) {
    return (
      <div className="flex flex-col gap-2 rounded-xl border bg-muted/40 p-3">
        <p className="text-sm font-medium">Audio grabado</p>
        <audio controls src={urlAudio} className="w-full" />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-start"
          disabled={deshabilitada}
          onClick={borrar}
        >
          <RotateCcw />
          Borrar y grabar de nuevo
        </Button>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={deshabilitada}
      onClick={() => (grabando ? recorderRef.current?.stop() : empezar())}
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-8 transition-colors disabled:opacity-50",
        grabando
          ? "border-destructive/60 bg-destructive/10 text-destructive"
          : "border-border hover:border-foreground/30 hover:bg-muted"
      )}
    >
      <span
        className={cn(
          "flex h-16 w-16 items-center justify-center rounded-full",
          grabando ? "animate-pulse bg-destructive text-white" : "bg-foreground text-background"
        )}
      >
        {grabando ? <Square className="h-6 w-6" /> : <Mic className="h-7 w-7" />}
      </span>
      <span className="text-base font-medium">
        {grabando ? `Grabando ${reloj} · tocá para terminar` : "Tocá para grabar un audio"}
      </span>
      {!grabando && <span className="text-xs text-muted-foreground">Hasta 10 minutos</span>}
    </button>
  );
}

/** Para mostrar el tipo de un punto como etiqueta de color. */
export function EtiquetaTipo({ tipo, className }: { tipo: TipoPunto; className?: string }) {
  const info = infoTipoPunto(tipo);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
        info.clase,
        className
      )}
    >
      {info.label}
    </span>
  );
}
