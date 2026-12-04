import { useState } from "react";
import { AlertTriangle, CloudOff, Loader2, MonitorSpeaker, Pause, Play, SkipForward, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useLiveRecorder } from "@/hooks/useLiveRecorder";
import { clock, liveRecorder, type LiveTopic } from "@/lib/live-recorder";
import { notifyError } from "@/lib/errors";
import { cn } from "@/lib/utils";

/** Medidor de volume (barrinhas). */
export function LevelMeter({ level, className }: { level: number; className?: string }) {
  const bars = 12;
  const lit = Math.round(level * bars);
  return (
    <span className={cn("inline-flex h-4 items-end gap-[2px]", className)} aria-hidden>
      {Array.from({ length: bars }, (_, i) => (
        <span
          key={i}
          className={cn("w-[3px] rounded-sm transition-colors", i < lit ? (i >= bars - 2 ? "bg-warning" : "bg-success") : "bg-muted-foreground/25")}
          style={{ height: `${30 + (i / (bars - 1)) * 70}%` }}
        />
      ))}
    </span>
  );
}

/**
 * Barra fixa no topo do planning enquanto a reunião é gravada: projeto, tempo, volume,
 * Pausar, Próximo projeto e Encerrar. Some quando não há gravação nem envio pendente.
 */
export function LiveRecorderBar({ topics }: { topics: LiveTopic[] }) {
  const live = useLiveRecorder();
  const [confirmStop, setConfirmStop] = useState(false);
  const [moving, setMoving] = useState(false);

  const recording = live.status !== "idle";
  if (!recording && !live.finishing.length && !live.pendingUploads) return null;

  const at = live.topic ? topics.findIndex((t) => t.projectId === live.topic!.projectId) : -1;
  const nextTopic = at >= 0 ? topics[at + 1] ?? null : null;
  const silent = live.status === "recording" && live.silentFor >= 30;

  const goNext = async () => {
    if (!nextTopic) return;
    setMoving(true);
    try {
      await liveRecorder.next(nextTopic);
    } catch (e) {
      notifyError(e, "Não foi possível começar a gravar o próximo projeto.");
    } finally {
      setMoving(false);
    }
  };

  return (
    <div className="no-print sticky top-14 z-20 -mx-1 rounded-xl border border-destructive/30 bg-card/95 p-3 shadow-sm backdrop-blur-md">
      {recording && (
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="relative flex h-3 w-3 shrink-0" aria-hidden>
              {live.status === "recording" && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-destructive/60" />}
              <span className={cn("relative inline-flex h-3 w-3 rounded-full", live.status === "recording" ? "bg-destructive" : "bg-muted-foreground")} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {live.status === "starting" ? "Preparando a gravação de " : live.status === "paused" ? "Pausado · " : "Gravando · "}
                {live.topic?.name}
              </p>
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                <span className="font-mono tabular-nums text-foreground">{clock(live.seconds)}</span>
                <LevelMeter level={live.status === "recording" ? live.level : 0} />
                {live.tabAudio && (
                  <span className="inline-flex items-center gap-1">
                    <MonitorSpeaker className="h-3.5 w-3.5" /> microfone + aba do Meet
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {live.status === "paused" ? (
              <Button size="sm" variant="outline" onClick={() => liveRecorder.resume()}>
                <Play className="mr-1.5 h-3.5 w-3.5" /> Continuar
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => liveRecorder.pause()} disabled={live.status !== "recording"}>
                <Pause className="mr-1.5 h-3.5 w-3.5" /> Pausar
              </Button>
            )}
            {nextTopic && (
              <Button size="sm" onClick={goNext} disabled={moving || live.status === "starting"} title={`Fecha ${live.topic?.name} e começa a gravar ${nextTopic.name}`}>
                {moving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <SkipForward className="mr-1.5 h-3.5 w-3.5" />}
                Próximo: {nextTopic.name}
              </Button>
            )}
            <Button size="sm" variant="destructive" onClick={() => setConfirmStop(true)} disabled={live.status === "starting"}>
              <Square className="mr-1.5 h-3.5 w-3.5 fill-current" /> Encerrar
            </Button>
          </div>
        </div>
      )}

      {(silent || live.tabLost || live.micLost) && recording && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-warning">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {live.micLost
            ? "O microfone foi desligado ou desconectado. Encerre e comece de novo depois de conectar."
            : silent
              ? `Não chega som há ${Math.floor(live.silentFor)} segundos. Confira se o microfone está ligado e não está no mudo.`
              : "O som da aba do Meet parou de ser compartilhado: a gravação segue só com o microfone."}
        </p>
      )}

      {(live.pendingUploads > 0 || live.finishing.length > 0) && (
        <p className={cn("flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground", recording && "mt-2 border-t pt-2")}>
          {live.offline ? <CloudOff className="h-3.5 w-3.5 text-warning" /> : <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {live.offline
            ? `Sem conexão: ${live.pendingUploads} ${live.pendingUploads === 1 ? "pedaço guardado" : "pedaços guardados"} neste computador. Sobem sozinhos quando a internet voltar.`
            : live.finishing.length
              ? `Fechando ${live.finishing.map((f) => f.name).join(", ")}: enviando o último pedaço...`
              : `Enviando ${live.pendingUploads} ${live.pendingUploads === 1 ? "pedaço" : "pedaços"}...`}
          <span className="basis-full sm:basis-auto">Não feche a página até terminar.</span>
        </p>
      )}

      <AlertDialog open={confirmStop} onOpenChange={setConfirmStop}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Encerrar a gravação?</AlertDialogTitle>
            <AlertDialogDescription>
              A gravação de <strong>{live.topic?.name}</strong> fecha, o último pedaço sobe e a transcrição termina em instantes. O microfone é liberado.
              {nextTopic && " Para seguir para o próximo projeto sem parar, use “Próximo”."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar gravando</AlertDialogCancel>
            <AlertDialogAction onClick={() => liveRecorder.stop()}>Encerrar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
