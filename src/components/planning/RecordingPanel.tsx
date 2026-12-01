import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clapperboard, Loader2, RotateCcw, Settings2, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { ACCEPTED_RECORDING, CHUNK_SECONDS, audioSupportProblem, prepareRecording } from "@/lib/audio/prepare";
import {
  chunkSummary,
  createRecording,
  deleteRecording,
  durationLabel,
  fetchAiSettings,
  fetchChunks,
  fetchLatestRecording,
  queueRecording,
  retryFailedChunks,
  transcribeNow,
  uploadChunk,
} from "@/lib/recording";
import { cn } from "@/lib/utils";

type Job = { phase: "preparing"; fraction: number; uploaded: number; fileName: string };

const fmtSize = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1).replace(".", ",")} GB` : `${Math.round(b / 1024 ** 2)} MB`);

/**
 * Gravação da reunião (vídeo do Meet ou áudio longo). O navegador prepara o áudio em pedaços
 * de 10 minutos e sobe só o áudio; a IA transcreve na fila do servidor. Quando termina, o
 * texto vira a transcrição do planning.
 */
export function RecordingPanel({ planningId, onOpenAiSettings }: { planningId: string; onOpenAiSettings: () => void }) {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { data: ai } = useQuery({ queryKey: ["ai-settings"], queryFn: fetchAiSettings, meta: { silent: true }, retry: false });
  const { data: rec } = useQuery({
    queryKey: ["planning-recording", planningId],
    queryFn: () => fetchLatestRecording(planningId),
    meta: { silent: true },
    retry: false,
    refetchInterval: (q) => (q.state.data?.status === "queued" ? 10_000 : false),
  });
  const { data: chunks = [] } = useQuery({
    queryKey: ["planning-recording-chunks", rec?.id],
    queryFn: () => fetchChunks(rec!.id),
    enabled: !!rec && rec.status !== "done",
    refetchInterval: rec?.status === "queued" ? 10_000 : false,
  });

  // Terminou: a transcrição do planning foi trocada pela da gravação.
  const lastStatus = useRef<string | null>(null);
  useEffect(() => {
    const s = rec?.status ?? null;
    if (lastStatus.current === "queued" && s === "done") {
      queryClient.invalidateQueries({ queryKey: ["planning-transcript", planningId] });
      toast.success("Gravação transcrita. O texto já está na aba Reunião.");
    }
    lastStatus.current = s;
  }, [rec?.status, planningId, queryClient]);

  // Não deixa fechar a página no meio do preparo.
  useEffect(() => {
    if (!job) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [job]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["planning-recording", planningId] });
    queryClient.invalidateQueries({ queryKey: ["planning-recording-chunks"] });
  };

  const start = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    const problem = await audioSupportProblem();
    if (problem) return notifyError(new Error(problem));

    const controller = new AbortController();
    abortRef.current = controller;
    setJob({ phase: "preparing", fraction: 0, uploaded: 0, fileName: file.name });
    try {
      // Mesmo arquivo de um envio interrompido: continua, sem subir de novo o que já foi.
      let recording = rec;
      let have = new Set<number>();
      if (recording && recording.status === "uploading" && recording.file_name === file.name && recording.file_size === file.size) {
        have = new Set((await fetchChunks(recording.id)).map((c) => c.idx));
      } else {
        if (recording && recording.status !== "done") await deleteRecording(planningId, recording.id);
        recording = await createRecording(planningId, file);
      }
      const id = recording.id;
      let uploaded = have.size;
      const result = await prepareRecording(file, {
        signal: controller.signal,
        onProgress: (fraction) => setJob((j) => (j ? { ...j, fraction } : j)),
        onChunk: async (c) => {
          if (!have.has(c.idx)) await uploadChunk(planningId, id, c);
          uploaded++;
          setJob((j) => (j ? { ...j, uploaded } : j));
        },
      });
      if (!result.chunks) throw new Error("Não achei áudio neste arquivo.");
      await queueRecording(id, result);
      toast.success(`Gravação enviada: ${durationLabel(result.durationSeconds)} em ${result.chunks} pedaços.`);
      if (ai?.enabled) transcribeNow().catch(() => undefined);
    } catch (e) {
      if ((e as Error)?.name === "AbortError") toast.message("Preparo cancelado. Escolha o mesmo arquivo para continuar de onde parou.");
      else notifyError(e, "Não foi possível preparar a gravação.");
    } finally {
      abortRef.current = null;
      setJob(null);
      refresh();
    }
  };

  const remove = useMutation({
    mutationFn: () => deleteRecording(planningId, rec!.id),
    onSuccess: () => {
      refresh();
      toast.success("Gravação apagada.");
    },
    onError: (e) => notifyError(e),
  });
  const retry = useMutation({
    mutationFn: () => retryFailedChunks(rec!.id),
    onSuccess: refresh,
    onError: (e) => notifyError(e),
  });
  const runNow = useMutation({
    mutationFn: transcribeNow,
    onSuccess: (r) => {
      refresh();
      toast.success(r.processed ? `${r.processed} ${r.processed === 1 ? "pedaço transcrito" : "pedaços transcritos"}.` : "Nada esperando na fila.");
    },
    onError: (e) => notifyError(e),
  });

  const sum = chunkSummary(chunks);
  const aiLine = ai ? (ai.enabled ? "IA ligada" : ai.key_hint ? "IA desligada" : "IA não configurada") : null;
  const fileInput = <input ref={fileRef} type="file" accept={ACCEPTED_RECORDING} className="hidden" onChange={(e) => start(e.target.files?.[0])} />;
  const aiButton = (
    <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={onOpenAiSettings}>
      <Settings2 className="mr-1.5 h-3.5 w-3.5" /> {aiLine ?? "Configuração da IA"}
    </Button>
  );

  let body: JSX.Element;
  if (job) {
    const estimated = Math.max(job.uploaded, Math.ceil(job.uploaded / Math.max(job.fraction, 0.01)));
    body = (
      <div className="space-y-2">
        <p className="text-sm">
          <Loader2 className="mr-1.5 inline h-3.5 w-3.5 animate-spin text-primary" />
          Preparando <strong>{job.fileName}</strong> · {Math.round(job.fraction * 100)}% · {job.uploaded}{" "}
          {job.uploaded === 1 ? "pedaço enviado" : "pedaços enviados"}
          {job.fraction > 0.05 && ` de ~${estimated}`}
        </p>
        <Progress value={job.fraction * 100} className="h-2" />
        <p className="text-xs text-muted-foreground">Deixe esta página aberta até terminar. O vídeo não sobe: só o áudio, em pedaços de 10 minutos.</p>
        <Button size="sm" variant="outline" onClick={() => abortRef.current?.abort()}>
          Cancelar
        </Button>
      </div>
    );
  } else if (rec && rec.status === "queued") {
    const pct = sum.total ? Math.round((sum.done / sum.total) * 100) : 0;
    body = (
      <div className="space-y-2">
        <p className="text-sm">
          <strong>{rec.file_name}</strong>
          {rec.duration_seconds ? ` · ${durationLabel(rec.duration_seconds)}` : ""} · {sum.done} de {sum.total} pedaços transcritos
        </p>
        <Progress value={pct} className="h-2" />
        {!ai?.enabled ? (
          <p className="flex items-start gap-1.5 text-xs text-warning">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />A IA está desligada: os pedaços esperam na fila e são transcritos assim que ela for ligada.
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">A transcrição roda no servidor a cada minuto. Pode fechar a página.</p>
        )}
        <div className="flex flex-wrap gap-2">
          {ai?.enabled && (
            <Button size="sm" variant="outline" onClick={() => runNow.mutate()} disabled={runNow.isPending}>
              <Zap className="mr-1.5 h-3.5 w-3.5" /> {runNow.isPending ? "Transcrevendo..." : "Transcrever agora"}
            </Button>
          )}
          <Button size="sm" variant="ghost" className="text-muted-foreground hover:text-destructive" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Cancelar gravação
          </Button>
        </div>
      </div>
    );
  } else if (rec && rec.status === "error") {
    const firstError = chunks.find((c) => c.status === "error")?.error;
    body = (
      <div className="space-y-2">
        <p className="flex items-start gap-1.5 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {rec.error ?? "A transcrição falhou."}
            {firstError && <span className="block text-xs">Motivo: {firstError}</span>}
          </span>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => retry.mutate()} disabled={retry.isPending}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Tentar de novo
          </Button>
          <Button size="sm" variant="ghost" className="text-muted-foreground hover:text-destructive" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Apagar gravação
          </Button>
        </div>
      </div>
    );
  } else if (rec && rec.status === "uploading") {
    body = (
      <div className="space-y-2">
        <p className="text-sm">
          O envio de <strong>{rec.file_name}</strong> ({fmtSize(rec.file_size)}) parou no meio. Escolha <strong>o mesmo arquivo</strong> para continuar
          de onde parou.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => fileRef.current?.click()}>
            Continuar envio
          </Button>
          <Button size="sm" variant="ghost" className="text-muted-foreground hover:text-destructive" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Apagar
          </Button>
        </div>
      </div>
    );
  } else {
    body = (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">
          Vídeo do Meet (MP4) ou áudio longo (M4A, MP3, WAV), de qualquer tamanho. O navegador separa só o áudio e sobe em pedaços de{" "}
          {CHUNK_SECONDS / 60} minutos; a IA transcreve no servidor.
        </p>
        {rec?.status === "done" && (
          <p className="flex items-center gap-1.5 text-xs text-success">
            <CheckCircle2 className="h-3.5 w-3.5" /> Última gravação transcrita: {rec.file_name}
            {rec.duration_seconds ? ` (${durationLabel(rec.duration_seconds)})` : ""}
          </p>
        )}
        <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
          Escolher vídeo ou áudio
        </Button>
      </div>
    );
  }

  return (
    <Card className={cn("p-4", rec?.status === "error" && !job && "border-destructive/40")}>
      {fileInput}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="rounded-lg bg-primary/10 p-2">
          <Clapperboard className="h-4 w-4 text-primary" />
        </div>
        <p className="flex-1 font-semibold">Gravação da reunião</p>
        {aiButton}
      </div>
      {body}
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar a gravação?</AlertDialogTitle>
            <AlertDialogDescription>Os pedaços de áudio e a fila somem. A transcrição já salva no planning não é mexida.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => remove.mutate()}>
              Apagar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
