import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ClipboardPaste,
  Clapperboard,
  FileSpreadsheet,
  FileUp,
  Loader2,
  MessagesSquare,
  Mic,
  MoreHorizontal,
  Plus,
  Sparkles,
  Trash2,
  X,
  Zap,
} from "lucide-react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { notifyError } from "@/lib/errors";
import { ACCEPTED_RECORDING, CHUNK_SECONDS, audioSupportProblem, prepareRecording } from "@/lib/audio/prepare";
import { createRecording, deleteRecording, durationLabel, fetchChunks, queueRecording, transcribeNow, uploadChunk } from "@/lib/recording";
import { continueAiSuggestions, fetchAiBlocksDone, startAiSuggestions } from "@/lib/planning-ai";
import {
  TRANSCRIPT_ACCEPT,
  TRANSCRIPT_SOURCE_LABEL,
  addTranscriptPart,
  countWords,
  deleteTranscriptPart,
  lastTimestamp,
  readTranscriptFile,
  type Transcript,
} from "@/lib/transcript";
import { topicState, topicText, type Topic, type TopicState } from "@/lib/meeting";
import { cn } from "@/lib/utils";
import { friendlyAiError } from "@/lib/ai-errors";
import { PasteDialog, TranscriptViewer } from "@/components/planning/TranscriptViewer";
import { RecordingRow } from "@/components/planning/RecordingRow";
import { SpreadsheetImportDialog } from "@/components/planning/SpreadsheetImportDialog";
import { TopicNotes } from "@/components/planning/TopicNotes";
import type { MeetingNote } from "@/lib/meeting-notes";
import { StartRecordingDialog } from "@/components/planning/StartRecordingDialog";
import { LevelMeter } from "@/components/planning/LiveRecorderBar";
import { useLiveRecorder } from "@/hooks/useLiveRecorder";
import { clock, liveRecorder } from "@/lib/live-recorder";

const intFmt = new Intl.NumberFormat("pt-BR");

const STATE_PILL: Record<TopicState, { label: string; className: string }> = {
  empty: { label: "Sem transcrição", className: "border-border bg-muted text-muted-foreground" },
  recording: { label: "Enviando gravação", className: "border-info/30 bg-info/10 text-info" },
  transcribing: { label: "Transcrevendo", className: "border-info/30 bg-info/10 text-info" },
  waiting_ai: { label: "Esperando a IA", className: "border-primary/30 bg-primary/10 text-primary" },
  reading: { label: "IA lendo", className: "border-primary/30 bg-primary/10 text-primary" },
  ready: { label: "Pronto", className: "border-success/30 bg-success/10 text-success" },
  error: { label: "Com erro", className: "border-destructive/30 bg-destructive/10 text-destructive" },
};

type Prep = { fraction: number; uploaded: number; fileName: string };

/**
 * Um projeto da pauta da reunião (ou os Assuntos gerais): as partes da transcrição (gravação
 * transcrita pela IA, arquivo ou texto colado), as gravações ainda na fila e as sugestões da IA.
 */
export function MeetingTopicCard({
  planningId,
  topic,
  position,
  aiEnabled,
  preparing,
  canMoveUp,
  canMoveDown,
  onMove,
  onRemove,
  onChanged,
  onGoToActivities,
  onOpenAiSettings,
  note = null,
}: {
  planningId: string;
  topic: Topic;
  /** Resumo e decisões deste projeto (da IA ou editados). */
  note?: MeetingNote | null;
  /** Número na pauta (os Assuntos gerais não têm). */
  position: number | null;
  aiEnabled: boolean;
  /** Planning em preparação: dá para mexer e gerar atividades. */
  preparing: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
  onChanged: () => void;
  onGoToActivities: () => void;
  onOpenAiSettings: () => void;
}) {
  const textRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [prep, setPrep] = useState<Prep | null>(null);
  const [reading, setReading] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [removePart, setRemovePart] = useState<Transcript | null>(null);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [startOpen, setStartOpen] = useState(false);
  const live = useLiveRecorder();
  const liveTopic = { planningId, projectId: topic.projectId, name: topic.name };
  // Este projeto está sendo gravado agora pelo gravador desta página.
  const liveHere = live.status !== "idle" && live.topic?.planningId === planningId && live.topic?.projectId === topic.projectId;
  const recordingElsewhere = live.status !== "idle" && !liveHere;

  const state = topicState(topic, aiEnabled);
  const job = topic.job;
  const jobRunning = !!job && ["queued", "merging"].includes(job.status);
  const { data: blocksDone = 0 } = useQuery({
    queryKey: ["planning-ai-blocks", job?.id],
    queryFn: () => fetchAiBlocksDone(job!.id),
    enabled: jobRunning,
    refetchInterval: jobRunning ? 8_000 : false,
  });

  // Não deixa fechar a página no meio do preparo da gravação.
  useEffect(() => {
    if (!prep) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [prep]);

  const save = useMutation({
    mutationFn: (input: Parameters<typeof addTranscriptPart>[2]) => addTranscriptPart(planningId, topic.projectId, input),
    onSuccess: (_, input) => {
      onChanged();
      setPasteOpen(false);
      setPasted("");
      setOpen(true);
      if (input.content.startsWith("PLANILHA:")) {
        setSheetOpen(false);
        toast.success("Planilha enviada. A IA começa a ler em instantes.");
      } else toast.success(aiEnabled && preparing ? "Transcrição salva. A IA começa a ler em até 1 minuto." : "Transcrição salva.");
    },
    onError: (e) => notifyError(e),
  });
  const removePartMut = useMutation({
    mutationFn: (id: string) => deleteTranscriptPart(id),
    onSuccess: () => {
      onChanged();
      toast.success("Parte da transcrição excluída.");
    },
    onError: (e) => notifyError(e),
  });
  const regenerate = useMutation({
    mutationFn: () => startAiSuggestions(planningId, topic.projectId),
    onSuccess: (r) => {
      onChanged();
      toast.success(`A IA vai ler ${topic.name} em ${r.blocks} ${r.blocks === 1 ? "parte" : "partes"}. Começa em até 1 minuto.`);
    },
    onError: (e) => notifyError(e),
  });
  const runNow = useMutation({ mutationFn: continueAiSuggestions, onSuccess: onChanged, onError: (e) => notifyError(e) });

  const onTextFile = async (file: File | undefined) => {
    if (textRef.current) textRef.current.value = "";
    if (!file) return;
    setReading(true);
    try {
      const content = await readTranscriptFile(file);
      save.mutate({ source: "file", file_name: file.name, content });
    } catch (e) {
      notifyError(e, "Não foi possível ler o arquivo.");
    } finally {
      setReading(false);
    }
  };

  const onAudioFile = async (file: File | undefined) => {
    if (audioRef.current) audioRef.current.value = "";
    if (!file) return;
    const problem = await audioSupportProblem();
    if (problem) return notifyError(new Error(problem));

    const controller = new AbortController();
    abortRef.current = controller;
    setPrep({ fraction: 0, uploaded: 0, fileName: file.name });
    try {
      // Mesmo arquivo de um envio interrompido deste projeto: continua de onde parou.
      const resumable = topic.openRecordings.find((r) => r.status === "uploading" && r.source !== "live" && r.file_name === file.name && r.file_size === file.size);
      let recording = resumable ?? null;
      let have = new Set<number>();
      if (recording) {
        have = new Set((await fetchChunks(recording.id)).map((c) => c.idx));
      } else {
        // Envios interrompidos de outros arquivos deste projeto não voltam mais: saem da fila.
        for (const r of topic.openRecordings.filter((x) => x.status === "uploading" && x.source !== "live")) await deleteRecording(planningId, r.id);
        recording = await createRecording(planningId, topic.projectId, file);
      }
      const id = recording.id;
      let uploaded = have.size;
      const result = await prepareRecording(file, {
        signal: controller.signal,
        onProgress: (fraction) => setPrep((j) => (j ? { ...j, fraction } : j)),
        onChunk: async (c) => {
          if (!have.has(c.idx)) await uploadChunk(planningId, id, c);
          uploaded++;
          setPrep((j) => (j ? { ...j, uploaded } : j));
        },
      });
      if (!result.chunks) throw new Error("Não achei áudio neste arquivo.");
      await queueRecording(id, result);
      toast.success(`Gravação de ${topic.name} enviada: ${durationLabel(result.durationSeconds)} em ${result.chunks} pedaços.`);
      if (aiEnabled) transcribeNow().catch(() => undefined);
    } catch (e) {
      if ((e as Error)?.name === "AbortError") toast.message("Preparo cancelado. Escolha o mesmo arquivo para continuar de onde parou.");
      else notifyError(e, "Não foi possível preparar a gravação.");
    } finally {
      abortRef.current = null;
      setPrep(null);
      onChanged();
    }
  };

  const words = topic.parts.reduce((s, p) => s + countWords(p.content), 0);
  const text = topic.parts.length ? topicText(topic.parts) : "";
  // "até 00:00:00" (gravação curta, só a marca do começo) não diz nada: fica escondido.
  const lastMark = topic.parts.length ? lastTimestamp(topic.parts[topic.parts.length - 1].content) : null;
  const until = lastMark && !/^0?0:00(:00)?$/.test(lastMark) ? lastMark : null;
  const busy = !!prep || reading || save.isPending || liveHere;
  const isProject = !!topic.projectId;
  // Envio no banco "enviando" sem preparo aberto nesta tela = envio que parou no meio.
  const uploadingRecs = topic.openRecordings.filter((r) => r.status === "uploading");
  const finishingHere = uploadingRecs.some((r) => liveRecorder.isLive(r.id));
  const pill = liveHere
    ? { label: live.status === "paused" ? "Gravação pausada" : "Gravando", className: "border-destructive/30 bg-destructive/10 text-destructive" }
    : prep || finishingHere
      ? STATE_PILL.recording
      : state === "recording"
        ? {
            label: uploadingRecs.some((r) => r.source === "live") ? "Gravação parada" : "Envio parado",
            className: "border-warning/30 bg-warning/10 text-warning",
          }
        : STATE_PILL[state];
  const nothingYet = !topic.parts.length && !topic.openRecordings.length && !liveHere;

  return (
    <Card className={cn("overflow-hidden", state === "error" && "border-destructive/40")}>
      <input ref={textRef} type="file" accept={TRANSCRIPT_ACCEPT} className="hidden" onChange={(e) => onTextFile(e.target.files?.[0])} />
      <input ref={audioRef} type="file" accept={ACCEPTED_RECORDING} className="hidden" onChange={(e) => onAudioFile(e.target.files?.[0])} />

      <div className="flex items-start gap-3 p-4">
        <div
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-semibold tabular-nums",
            isProject ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
          )}
          aria-hidden
        >
          {position ?? <MessagesSquare className="h-4 w-4" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="font-semibold">{topic.name}</p>
            <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", pill.className)}>{pill.label}</span>
            {isProject && !topic.inAgenda && (
              <span className="rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-xs text-warning">fora da pauta</span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {liveHere
              ? "Gravando agora. A transcrição aparece aqui quando você passar para o próximo projeto ou encerrar."
              : topic.parts.length
              ? `${topic.parts.length} ${topic.parts.length === 1 ? "parte" : "partes"} · ${intFmt.format(words)} palavras${until ? ` · até ${until}` : ""}`
              : topic.openRecordings.length || prep
                ? "A transcrição aparece aqui quando a gravação terminar de ser transcrita."
                : isProject
                ? "Ainda sem transcrição. Suba a gravação ou o texto da conversa sobre este projeto."
                : "Avisos e combinados que não são de um projeto só."}
          </p>
        </div>
        {isProject && preparing && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0 text-muted-foreground" aria-label={`Opções de ${topic.name}`}>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem disabled={!canMoveUp} onClick={() => onMove(-1)}>
                <ArrowUp className="mr-2 h-4 w-4" /> Subir na pauta
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!canMoveDown} onClick={() => onMove(1)}>
                <ArrowDown className="mr-2 h-4 w-4" /> Descer na pauta
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={topic.parts.length > 0 || topic.openRecordings.length > 0 || !topic.inAgenda}
                onClick={onRemove}
                className="text-destructive focus:text-destructive"
              >
                <X className="mr-2 h-4 w-4" /> Tirar da pauta
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <div className="space-y-3 px-4 pb-4">
        {prep && (
          <div className="space-y-2 rounded-md border p-3">
            <p className="text-sm">
              <Loader2 className="mr-1.5 inline h-3.5 w-3.5 animate-spin text-primary" />
              Preparando <strong>{prep.fileName}</strong> · {Math.round(prep.fraction * 100)}% · {prep.uploaded}{" "}
              {prep.uploaded === 1 ? "pedaço enviado" : "pedaços enviados"}
            </p>
            <Progress value={prep.fraction * 100} className="h-1.5" />
            <div className="flex flex-wrap items-center gap-2">
              <p className="flex-1 text-xs text-muted-foreground">
                Deixe esta página aberta até terminar. Só o áudio sobe, em pedaços de {CHUNK_SECONDS / 60} minutos.
              </p>
              <Button size="sm" variant="outline" onClick={() => abortRef.current?.abort()}>
                Cancelar
              </Button>
            </div>
          </div>
        )}

        {liveHere && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
            <Mic className="h-4 w-4 text-destructive" />
            <span className="font-mono tabular-nums">{clock(live.seconds)}</span>
            <LevelMeter level={live.status === "recording" ? live.level : 0} />
            <span className="basis-full text-xs text-muted-foreground sm:basis-auto">
              Os pedaços sobem a cada 5 minutos. Os botões da gravação ficam na barra do topo.
            </span>
          </div>
        )}

        {!prep &&
          topic.openRecordings.filter((r) => !(liveHere && r.id === live.recordingId)).map((r) => (
            <RecordingRow key={r.id} planningId={planningId} rec={r} aiEnabled={aiEnabled} onResume={() => audioRef.current?.click()} onChanged={onChanged} />
          ))}

        {topic.parts.length > 0 && preparing && (
          <AiLine
            state={state}
            topic={topic}
            aiEnabled={aiEnabled}
            blocksDone={blocksDone}
            runningNow={runNow.isPending}
            onRunNow={() => runNow.mutate()}
            onGoToActivities={onGoToActivities}
            onOpenAiSettings={onOpenAiSettings}
          />
        )}

        {(topic.parts.length > 0 || note) && (
          <TopicNotes planningId={planningId} projectId={topic.projectId} topicName={topic.name} note={note} reading={jobRunning || state === "waiting_ai"} />
        )}

        <div className="flex flex-wrap items-center gap-2">
          {preparing && !liveHere && (
            <Button
              size="sm"
              variant={nothingYet && !recordingElsewhere ? "default" : "outline"}
              className={nothingYet && !recordingElsewhere ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : undefined}
              disabled={busy || live.status === "starting"}
              onClick={() =>
                recordingElsewhere
                  ? liveRecorder.next(liveTopic).catch((e) => notifyError(e, "Não foi possível passar a gravação para este projeto."))
                  : setStartOpen(true)
              }
              title={recordingElsewhere ? `Fecha a gravação de ${live.topic?.name} e começa a gravar ${topic.name}` : undefined}
            >
              <Mic className="mr-1.5 h-3.5 w-3.5" /> {recordingElsewhere ? "Gravar este agora" : "Gravar"}
            </Button>
          )}
          {preparing && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" disabled={busy}>
                  <Plus className="mr-1.5 h-3.5 w-3.5" /> {reading ? "Lendo..." : topic.parts.length ? "Adicionar parte" : "Adicionar transcrição"}
                  <ChevronDown className="ml-1 h-3.5 w-3.5 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64">
                <DropdownMenuItem onClick={() => audioRef.current?.click()}>
                  <Clapperboard className="mr-2 h-4 w-4" />
                  <span>
                    Arquivo de gravação <span className="block text-xs text-muted-foreground">Vídeo do Meet ou áudio: a IA transcreve</span>
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => textRef.current?.click()}>
                  <FileUp className="mr-2 h-4 w-4" />
                  <span>
                    Arquivo de texto <span className="block text-xs text-muted-foreground">.txt, .vtt ou .docx</span>
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setSheetOpen(true)}>
                  <FileSpreadsheet className="mr-2 h-4 w-4" />
                  <span>
                    Planilha <span className="block text-xs text-muted-foreground">.xlsx ou .csv com atividades já planejadas</span>
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setPasteOpen(true)}>
                  <ClipboardPaste className="mr-2 h-4 w-4" />
                  <span>
                    Colar texto <span className="block text-xs text-muted-foreground">Copiado do Meet ou de outro lugar</span>
                  </span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {topic.parts.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
              <ChevronDown className={cn("mr-1.5 h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
              {open ? "Esconder transcrição" : "Ver transcrição"}
            </Button>
          )}
          {topic.parts.length > 0 && preparing && aiEnabled && !jobRunning && state !== "waiting_ai" && (
            <Button size="sm" variant="ghost" className="sm:ml-auto" onClick={() => setConfirmRegenerate(true)} disabled={regenerate.isPending}>
              <Sparkles className="mr-1.5 h-3.5 w-3.5" /> {regenerate.isPending ? "Enviando..." : "Gerar atividades de novo"}
            </Button>
          )}
        </div>

        {open && topic.parts.length > 0 && (
          <div className="space-y-3 border-t pt-3">
            <ul className="divide-y rounded-md border text-sm">
              {topic.parts.map((p, i) => (
                <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="w-14 shrink-0 text-xs font-medium text-muted-foreground">Parte {i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {TRANSCRIPT_SOURCE_LABEL[p.source] ?? p.source}
                    {p.file_name && <span className="text-muted-foreground"> · {p.file_name}</span>}
                  </span>
                  <span className="hidden shrink-0 text-xs tabular-nums text-muted-foreground sm:inline">
                    {intFmt.format(countWords(p.content))} palavras · {format(new Date(p.created_at), "dd/MM HH:mm")}
                  </span>
                  {preparing && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                      aria-label={`Excluir a parte ${i + 1}`}
                      onClick={() => setRemovePart(p)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            <TranscriptViewer text={text} />
          </div>
        )}
      </div>

      {startOpen && <StartRecordingDialog open={startOpen} onOpenChange={setStartOpen} topic={liveTopic} />}
      <PasteDialog
        open={pasteOpen}
        onOpenChange={setPasteOpen}
        topicName={topic.name}
        value={pasted}
        onChange={setPasted}
        saving={save.isPending}
        onSave={() => save.mutate({ source: "paste", file_name: null, content: pasted })}
      />
      {sheetOpen && (
        <SpreadsheetImportDialog
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          topicName={topic.name}
          projectId={topic.projectId}
          saving={save.isPending}
          onSend={(v) => save.mutate({ source: "file", file_name: v.file_name, content: v.content })}
        />
      )}
      <AlertDialog open={!!removePart} onOpenChange={(v) => !v && setRemovePart(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir esta parte da transcrição?</AlertDialogTitle>
            <AlertDialogDescription>
              O texto some de {topic.name}. As outras partes e as atividades não são mexidas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => removePart && removePartMut.mutate(removePart.id)}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={confirmRegenerate} onOpenChange={setConfirmRegenerate}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Gerar as atividades de {topic.name} de novo?</AlertDialogTitle>
            <AlertDialogDescription>
              A IA lê de novo a transcrição deste projeto. As sugestões dele <strong>ainda não revisadas</strong> são trocadas; as que você confirmou ou
              editou ficam. Os outros projetos não são mexidos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => regenerate.mutate()}>Gerar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

/** O que a IA está fazendo com este projeto. */
function AiLine({
  state,
  topic,
  aiEnabled,
  blocksDone,
  runningNow,
  onRunNow,
  onGoToActivities,
  onOpenAiSettings,
}: {
  state: TopicState;
  topic: Topic;
  aiEnabled: boolean;
  blocksDone: number;
  runningNow: boolean;
  onRunNow: () => void;
  onGoToActivities: () => void;
  onOpenAiSettings: () => void;
}) {
  const job = topic.job;
  if (!aiEnabled) {
    return (
      <p className="flex flex-wrap items-center gap-1.5 text-xs text-warning">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> A IA está desligada: as atividades deste projeto não são sugeridas.
        <button type="button" onClick={onOpenAiSettings} className="font-medium underline-offset-2 hover:underline">
          Configuração da IA
        </button>
      </p>
    );
  }
  if (state === "reading" && job) {
    const total = job.blocks_total || 1;
    const pct = job.status === "merging" ? 100 : Math.round((blocksDone / total) * 100);
    return (
      <div className="space-y-2 rounded-md bg-primary/5 p-3">
        <p className="text-sm">
          <Loader2 className="mr-1.5 inline h-3.5 w-3.5 animate-spin text-primary" />
          {job.status === "merging" || blocksDone >= total
            ? "Juntando as sugestões e tirando as repetidas..."
            : total === 1
              ? "A IA está lendo a conversa..."
              : `A IA está lendo a parte ${Math.min(blocksDone + 1, total)} de ${total}`}
        </p>
        <Progress value={pct} className="h-1.5" />
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex-1 text-xs text-muted-foreground">Roda no servidor a cada minuto. Pode fechar a página.</p>
          <Button size="sm" variant="outline" onClick={onRunNow} disabled={runningNow}>
            <Zap className="mr-1.5 h-3.5 w-3.5" /> {runningNow ? "Lendo..." : "Continuar agora"}
          </Button>
        </div>
      </div>
    );
  }
  if (state === "waiting_ai") {
    return (
      <p className="flex items-center gap-1.5 text-sm text-primary">
        <Sparkles className="h-4 w-4 shrink-0" /> A IA começa a ler {topic.projectId ? "este projeto" : "os assuntos gerais"} em até 1 minuto.
      </p>
    );
  }
  if (job?.status === "error" && state === "error") {
    return (
      <p className="flex items-start gap-1.5 text-sm text-destructive">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {job.error ? friendlyAiError(job.error) : "A IA não conseguiu terminar."}
      </p>
    );
  }
  if (job?.status === "done") {
    return (
      <p className="flex items-start gap-1.5 text-sm text-success">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          {job.suggestions ?? 0} {job.suggestions === 1 ? "atividade sugerida" : "atividades sugeridas"}
          {job.replaced ? ` (trocou ${job.replaced} ainda não revisadas)` : ""}.{" "}
          {(job.suggestions ?? 0) > 0 && (
            <button type="button" onClick={onGoToActivities} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
              Revisar em Atividades <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </span>
      </p>
    );
  }
  return null;
}
