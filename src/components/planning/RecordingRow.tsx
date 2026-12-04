import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Clapperboard, Loader2, Mic, RotateCcw, Send, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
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
import { notifyError } from "@/lib/errors";
import { friendlyAiError } from "@/lib/ai-errors";
import {
  chunkSummary,
  closeInterruptedRecording,
  deleteRecording,
  durationLabel,
  fetchChunks,
  retryFailedChunks,
  transcribeNow,
  type Recording,
} from "@/lib/recording";
import { liveRecorder } from "@/lib/live-recorder";
import { useLiveRecorder } from "@/hooks/useLiveRecorder";

const fmtSize = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1).replace(".", ",")} GB` : `${Math.round(b / 1024 ** 2)} MB`);

/** Uma gravação de um projeto que ainda não terminou: enviando, transcrevendo ou com erro. */
export function RecordingRow({
  planningId,
  rec,
  aiEnabled,
  onResume,
  onChanged,
}: {
  planningId: string;
  rec: Recording;
  aiEnabled: boolean;
  /** Envio interrompido: escolher o mesmo arquivo de novo. */
  onResume: () => void;
  onChanged: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { data: chunks = [] } = useQuery({
    queryKey: ["planning-recording-chunks", rec.id],
    queryFn: () => fetchChunks(rec.id),
    refetchInterval: rec.status === "queued" ? 10_000 : false,
  });
  const sum = chunkSummary(chunks);
  const isLiveSource = rec.source === "live";
  useLiveRecorder(); // atualiza quando o gravador termina de fechar esta gravação
  const closingHere = isLiveSource && liveRecorder.isLive(rec.id);

  const remove = useMutation({
    mutationFn: () => deleteRecording(planningId, rec.id),
    onSuccess: () => {
      onChanged();
      toast.success("Gravação apagada.");
    },
    onError: (e) => notifyError(e),
  });
  const retry = useMutation({ mutationFn: () => retryFailedChunks(rec.id), onSuccess: onChanged, onError: (e) => notifyError(e) });
  const closeInterrupted = useMutation({
    mutationFn: () => closeInterruptedRecording(rec.id),
    onSuccess: (n) => {
      onChanged();
      if (n) {
        toast.success(`${n} ${n === 1 ? "pedaço vai" : "pedaços vão"} ser transcritos.`);
        if (aiEnabled) transcribeNow().catch(() => undefined);
      } else toast.message("Nenhum pedaço desta gravação chegou ao servidor.");
    },
    onError: (e) => notifyError(e),
  });
  const runNow = useMutation({
    mutationFn: transcribeNow,
    onSuccess: (r) => {
      onChanged();
      toast.success(r.processed ? `${r.processed} ${r.processed === 1 ? "pedaço transcrito" : "pedaços transcritos"}.` : "Nada esperando na fila.");
    },
    onError: (e) => notifyError(e),
  });

  const title = (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      {isLiveSource ? <Mic className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : <Clapperboard className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
      <strong className="truncate font-medium">{rec.file_name}</strong>
      {rec.duration_seconds ? <span className="shrink-0 text-muted-foreground">· {durationLabel(rec.duration_seconds)}</span> : null}
    </span>
  );
  const deleteButton = (label: string) => (
    <Button size="sm" variant="ghost" className="text-muted-foreground hover:text-destructive" onClick={() => setConfirmDelete(true)}>
      <Trash2 className="mr-1.5 h-3.5 w-3.5" /> {label}
    </Button>
  );

  let body: JSX.Element;
  if (rec.status === "queued") {
    const pct = sum.total ? Math.round((sum.done / sum.total) * 100) : 0;
    body = (
      <>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
          {title}
          <span className="text-xs tabular-nums text-muted-foreground">
            {sum.done} de {sum.total} pedaços transcritos
          </span>
        </div>
        <Progress value={pct} className="h-1.5" />
        {!aiEnabled && (
          <p className="flex items-start gap-1.5 text-xs text-warning">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />A IA está desligada: os pedaços esperam na fila e são transcritos assim que ela for ligada.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {aiEnabled && (
            <Button size="sm" variant="outline" onClick={() => runNow.mutate()} disabled={runNow.isPending}>
              <Zap className="mr-1.5 h-3.5 w-3.5" /> {runNow.isPending ? "Transcrevendo..." : "Transcrever agora"}
            </Button>
          )}
          {deleteButton("Cancelar gravação")}
        </div>
      </>
    );
  } else if (rec.status === "error") {
    const firstError = chunks.find((c) => c.status === "error")?.error;
    body = (
      <>
        <div className="text-sm">{title}</div>
        <p className="flex items-start gap-1.5 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {rec.error ?? "A transcrição falhou."}
            {firstError && <span className="block text-xs">Motivo: {friendlyAiError(firstError)}</span>}
          </span>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => retry.mutate()} disabled={retry.isPending}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Tentar de novo
          </Button>
          {deleteButton("Apagar gravação")}
        </div>
      </>
    );
  } else if (closingHere) {
    body = (
      <>
        <div className="text-sm">{title}</div>
        <p className="text-sm text-muted-foreground">
          <Loader2 className="mr-1.5 inline h-3.5 w-3.5 animate-spin" />
          Fechando a gravação: enviando o último pedaço. A transcrição começa logo em seguida.
        </p>
      </>
    );
  } else if (isLiveSource) {
    body = (
      <>
        <div className="text-sm">{title}</div>
        <p className="text-sm text-muted-foreground">
          A gravação parou no meio (a página foi fechada ou a internet caiu).{" "}
          {chunks.length
            ? `${chunks.length} ${chunks.length === 1 ? "pedaço chegou" : "pedaços chegaram"} ao servidor${chunks.length ? ` (até ${durationLabel(chunks[chunks.length - 1].start_seconds + chunks[chunks.length - 1].duration_seconds)})` : ""}.`
            : "Nenhum pedaço chegou ao servidor."}
        </p>
        <div className="flex flex-wrap gap-2">
          {chunks.length > 0 && (
            <Button size="sm" onClick={() => closeInterrupted.mutate()} disabled={closeInterrupted.isPending}>
              <Send className="mr-1.5 h-3.5 w-3.5" /> {closeInterrupted.isPending ? "Enviando..." : "Transcrever o que chegou"}
            </Button>
          )}
          {deleteButton("Apagar")}
        </div>
      </>
    );
  } else {
    body = (
      <>
        <div className="text-sm">{title}</div>
        <p className="text-sm text-muted-foreground">
          O envio ({fmtSize(rec.file_size)}) parou no meio. Escolha <strong className="text-foreground">o mesmo arquivo</strong> para continuar de onde parou.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={onResume}>
            Continuar envio
          </Button>
          {deleteButton("Apagar")}
        </div>
      </>
    );
  }

  return (
    <div className={rec.status === "error" ? "space-y-2 rounded-md border border-destructive/40 p-3" : "space-y-2 rounded-md border p-3"}>
      {body}
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar a gravação?</AlertDialogTitle>
            <AlertDialogDescription>Os pedaços de áudio e a fila somem. As partes da transcrição já salvas não são mexidas.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => remove.mutate()}>
              Apagar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
