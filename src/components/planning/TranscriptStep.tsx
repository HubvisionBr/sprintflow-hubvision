import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderKanban, HardDriveUpload, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { notifyError } from "@/lib/errors";
import { updatePlanning } from "@/lib/planning";
import { fetchTranscripts } from "@/lib/transcript";
import { fetchAiSettings, fetchRecordings } from "@/lib/recording";
import { fetchAiJobs } from "@/lib/planning-ai";
import { buildTopics, moveInAgenda, topicState } from "@/lib/meeting";
import { fetchMeetingNotes } from "@/lib/meeting-notes";
import { MeetingTopicCard } from "@/components/planning/MeetingTopicCard";
import { useLiveRecorder } from "@/hooks/useLiveRecorder";
import { discardStored, resendStored, storedChunksFor } from "@/lib/live-recorder";
import type { PlanningData } from "@/components/planning/planning-context";

/**
 * Etapa "Reunião": a reunião é dividida por projeto (a pauta). Cada projeto tem a sua
 * transcrição, em partes: gravação transcrita pela IA, arquivo (.txt, .vtt, .docx) ou texto
 * colado. Quando a transcrição de um projeto fica pronta, a IA lê e sugere as atividades
 * dele. Só o Admin vê.
 */
export function TranscriptStep({
  data,
  onOpenAiSettings,
  onGoToActivities,
}: {
  data: PlanningData;
  onOpenAiSettings: () => void;
  onGoToActivities: () => void;
}) {
  const queryClient = useQueryClient();
  const planning = data.planning;
  const planningId = planning.id;
  const preparing = planning.status === "preparing";
  const agenda = useMemo(() => planning.agenda ?? [], [planning.agenda]);
  const [adding, setAdding] = useState("");
  // Algum projeto esperando a IA começar a ler (atualizado a cada render, lido pelo polling).
  const waitingRef = useRef(false);

  const { data: ai } = useQuery({ queryKey: ["ai-settings"], queryFn: fetchAiSettings, meta: { silent: true }, retry: false });
  const aiEnabled = !!ai?.enabled;

  const { data: recordings = [], isPending: recPending } = useQuery({
    queryKey: ["planning-recordings", planningId],
    queryFn: () => fetchRecordings(planningId),
    meta: { silent: true },
    retry: false,
    refetchInterval: (q) => (q.state.data?.some((r) => r.status === "queued") ? 10_000 : false),
  });
  const transcribing = recordings.some((r) => r.status === "queued");

  const { data: parts = [], isPending: partsPending } = useQuery({
    queryKey: ["planning-transcripts", planningId],
    queryFn: () => fetchTranscripts(planningId),
    meta: { silent: true },
    retry: false,
    refetchInterval: transcribing ? 10_000 : false,
  });

  const { data: jobs = [] } = useQuery({
    queryKey: ["planning-ai-jobs", planningId],
    queryFn: () => fetchAiJobs(planningId),
    meta: { silent: true },
    retry: false,
    refetchInterval: (q) => {
      const running = q.state.data?.some((j) => ["queued", "merging"].includes(j.status));
      return running || transcribing || waitingRef.current ? 8_000 : false;
    },
  });

  const { data: notes = [] } = useQuery({
    queryKey: ["planning-meeting-notes", planningId],
    queryFn: () => fetchMeetingNotes(planningId),
    meta: { silent: true },
    retry: false,
  });
  const noteOf = (projectId: string | null) => notes.find((n) => n.project_id === projectId) ?? null;

  const topics = useMemo(
    () => buildTopics({ agenda, projectName: data.projectName, parts, recordings, jobs }),
    [agenda, data.projectName, parts, recordings, jobs]
  );
  waitingRef.current = preparing && topics.some((t) => topicState(t, aiEnabled) === "waiting_ai");

  // Gravador: recarrega quando ele abre/fecha uma gravação ou termina de enviar pedaços.
  const live = useLiveRecorder();
  const { data: stored = [], refetch: refetchStored } = useQuery({
    queryKey: ["planning-stored-chunks", planningId],
    queryFn: () => storedChunksFor(planningId),
    meta: { silent: true },
    retry: false,
  });
  const resend = useMutation({
    mutationFn: () => resendStored(planningId),
    onSuccess: (n) => {
      refetchStored();
      toast.success(`Enviando ${n} ${n === 1 ? "pedaço guardado" : "pedaços guardados"}.`);
    },
    onError: (e) => notifyError(e),
  });
  const discard = useMutation({
    mutationFn: () => discardStored(planningId),
    onSuccess: () => {
      refetchStored();
      toast.success("Pedaços guardados descartados.");
    },
    onError: (e) => notifyError(e),
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["planning-transcripts", planningId] });
    queryClient.invalidateQueries({ queryKey: ["planning-recordings", planningId] });
    queryClient.invalidateQueries({ queryKey: ["planning-recording-chunks"] });
    queryClient.invalidateQueries({ queryKey: ["planning-ai-jobs", planningId] });
  };

  const liveSignal = `${live.rev}:${live.pendingUploads}`;
  useEffect(() => {
    queryClient.invalidateQueries({ queryKey: ["planning-recordings", planningId] });
    queryClient.invalidateQueries({ queryKey: ["planning-recording-chunks"] });
    queryClient.invalidateQueries({ queryKey: ["planning-transcripts", planningId] });
    queryClient.invalidateQueries({ queryKey: ["planning-stored-chunks", planningId] });
  }, [liveSignal, planningId, queryClient]);

  // Avisos quando algo termina no servidor: gravação transcrita, sugestões da IA prontas.
  const lastRec = useRef(new Map<string, string>());
  useEffect(() => {
    const name = (projectId: string | null) => topics.find((t) => t.projectId === projectId)?.name ?? "projeto";
    for (const r of recordings) {
      const before = lastRec.current.get(r.id);
      if (before === "queued" && r.status === "done") {
        queryClient.invalidateQueries({ queryKey: ["planning-transcripts", planningId] });
        toast.success(`Gravação de ${name(r.project_id)} transcrita.`);
      }
      lastRec.current.set(r.id, r.status);
    }
  }, [recordings, topics, planningId, queryClient]);
  const lastJob = useRef(new Map<string, string>());
  useEffect(() => {
    for (const j of jobs) {
      const before = lastJob.current.get(j.id);
      if (before && ["queued", "merging"].includes(before) && j.status === "done") {
        queryClient.invalidateQueries({ queryKey: ["planning-drafts"] });
        queryClient.invalidateQueries({ queryKey: ["planning-meeting-notes", planningId] });
        const name = topics.find((t) => t.projectId === j.project_id)?.name ?? "projeto";
        const n = j.suggestions ?? 0;
        toast.success(`A IA sugeriu ${n} ${n === 1 ? "atividade" : "atividades"} para ${name}.`, {
          description: n ? "Revise e distribua na aba Atividades." : undefined,
          action: n ? { label: "Abrir", onClick: onGoToActivities } : undefined,
          duration: 10_000,
        });
      }
      lastJob.current.set(j.id, j.status);
    }
  }, [jobs, topics, queryClient, onGoToActivities, planningId]);

  const saveAgenda = useMutation({
    mutationFn: (next: string[]) => updatePlanning(planningId, { agenda: next }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["plannings"] }),
    onError: (e) => notifyError(e),
  });

  const available = data.plannableProjects.filter((p) => !agenda.includes(p.id)).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const projectTopics = topics.filter((t) => t.projectId);
  const general = topics.find((t) => !t.projectId)!;

  if (recPending || partsPending) return <Skeleton className="h-48 rounded-xl" />;

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-primary/10 p-2">
            <FolderKanban className="h-4 w-4 text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Pauta da reunião</p>
            <p className="text-xs text-muted-foreground">
              Um cartão por projeto, na ordem da conversa. Suba a gravação (ou o texto) de cada projeto: a IA transcreve e sugere as atividades dele.
            </p>
          </div>
        </div>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          {preparing && (
          <div className="sm:w-80">
            <Select
              value={adding}
              onValueChange={(v) => {
                setAdding("");
                saveAgenda.mutate([...agenda, v]);
              }}
              disabled={!available.length || saveAgenda.isPending}
            >
              <SelectTrigger aria-label="Adicionar projeto à pauta">
                <SelectValue placeholder={available.length ? "+ Adicionar projeto à pauta" : "Todos os projetos já estão na pauta"} />
              </SelectTrigger>
              <SelectContent>
                {available.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          )}
          <Button size="sm" variant="ghost" className="self-start text-muted-foreground sm:ml-auto sm:self-auto" onClick={onOpenAiSettings}>
            <Settings2 className="mr-1.5 h-3.5 w-3.5" /> {ai ? (ai.enabled ? "IA ligada" : ai.key_hint ? "IA desligada" : "IA não configurada") : "Configuração da IA"}
          </Button>
        </div>
      </Card>

      {stored.length > 0 && live.status === "idle" && (
        <Card className="flex flex-col gap-3 border-warning/40 bg-warning/5 p-4 sm:flex-row sm:items-center">
          <HardDriveUpload className="h-5 w-5 shrink-0 text-warning" />
          <p className="flex-1 text-sm">
            <strong>
              {stored.length} {stored.length === 1 ? "pedaço de gravação ficou guardado" : "pedaços de gravação ficaram guardados"}
            </strong>{" "}
            neste computador sem subir (a página fechou ou a internet caiu durante a gravação). Envie para não perder essa parte da conversa.
          </p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => resend.mutate()} disabled={resend.isPending}>
              Enviar agora
            </Button>
            <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => discard.mutate()} disabled={discard.isPending}>
              Descartar
            </Button>
          </div>
        </Card>
      )}

      {projectTopics.length === 0 && (
        <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          Nenhum projeto na pauta ainda. Adicione os projetos na ordem em que vão ser conversados.
        </p>
      )}

      {projectTopics.map((t, i) => {
        const at = agenda.indexOf(t.projectId!);
        return (
          <MeetingTopicCard
            key={t.key}
            planningId={planningId}
            topic={t}
            note={noteOf(t.projectId)}
            position={i + 1}
            aiEnabled={aiEnabled}
            preparing={preparing}
            canMoveUp={at > 0}
            canMoveDown={at >= 0 && at < agenda.length - 1}
            onMove={(delta) => saveAgenda.mutate(moveInAgenda(agenda, t.projectId!, delta))}
            onRemove={() => saveAgenda.mutate(agenda.filter((id) => id !== t.projectId))}
            onChanged={refresh}
            onGoToActivities={onGoToActivities}
            onOpenAiSettings={onOpenAiSettings}
          />
        );
      })}

      <MeetingTopicCard
        planningId={planningId}
        topic={general}
        note={noteOf(null)}
        position={null}
        aiEnabled={aiEnabled}
        preparing={preparing}
        canMoveUp={false}
        canMoveDown={false}
        onMove={() => undefined}
        onRemove={() => undefined}
        onChanged={refresh}
        onGoToActivities={onGoToActivities}
        onOpenAiSettings={onOpenAiSettings}
      />
    </div>
  );
}
