import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, CheckCircle2, Loader2, Settings2, Sparkles, Zap } from "lucide-react";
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
import { fetchAiSettings } from "@/lib/recording";
import { continueAiSuggestions, fetchAiBlocksDone, fetchLatestAiJob, startAiSuggestions } from "@/lib/planning-ai";
import { cn } from "@/lib/utils";

/**
 * "Gerar atividades com IA": a IA lê a transcrição em partes (no servidor, a cada minuto)
 * e grava as sugestões em Atividades, "a revisar". Mostra o andamento e o resultado.
 */
export function AiSuggestPanel({
  planningId,
  onOpenAiSettings,
  onGoToActivities,
}: {
  planningId: string;
  onOpenAiSettings: () => void;
  onGoToActivities: () => void;
}) {
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const { data: ai } = useQuery({ queryKey: ["ai-settings"], queryFn: fetchAiSettings, meta: { silent: true }, retry: false });
  const { data: job } = useQuery({
    queryKey: ["planning-ai-job", planningId],
    queryFn: () => fetchLatestAiJob(planningId),
    meta: { silent: true },
    retry: false,
    refetchInterval: (q) => (q.state.data && ["queued", "merging"].includes(q.state.data.status) ? 8_000 : false),
  });
  const running = !!job && ["queued", "merging"].includes(job.status);
  const { data: done = 0 } = useQuery({
    queryKey: ["planning-ai-blocks", job?.id],
    queryFn: () => fetchAiBlocksDone(job!.id),
    enabled: running,
    refetchInterval: running ? 8_000 : false,
  });

  // Terminou: atualiza a lista de atividades.
  const last = useRef<string | null>(null);
  useEffect(() => {
    const s = job?.status ?? null;
    if (last.current && ["queued", "merging"].includes(last.current) && s === "done") {
      queryClient.invalidateQueries({ queryKey: ["planning-drafts"] });
      toast.success(`A IA sugeriu ${job?.suggestions ?? 0} atividades. Revise em Atividades.`);
    }
    last.current = s;
  }, [job?.status, job?.suggestions, queryClient]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["planning-ai-job", planningId] });
    queryClient.invalidateQueries({ queryKey: ["planning-ai-blocks"] });
  };

  const start = useMutation({
    mutationFn: () => startAiSuggestions(planningId),
    onSuccess: (r) => {
      refresh();
      toast.success(`A IA vai ler a reunião em ${r.blocks} ${r.blocks === 1 ? "parte" : "partes"}. Começa em até 1 minuto.`);
    },
    onError: (e) => notifyError(e),
  });
  const runNow = useMutation({
    mutationFn: continueAiSuggestions,
    onSuccess: refresh,
    onError: (e) => notifyError(e),
  });

  const aiReady = !!ai?.enabled;
  const pct = job?.blocks_total ? Math.round((done / job.blocks_total) * 100) : 0;

  return (
    <Card className={cn("space-y-3 p-4", job?.status === "error" && !running && "border-destructive/40")}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="rounded-lg bg-primary/10 p-2">
          <Sparkles className="h-4 w-4 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Gerar atividades com IA</p>
          <p className="text-xs text-muted-foreground">
            A IA lê a reunião e sugere as atividades com projeto, responsável, tempo e o trecho de onde saiu. Você revisa antes de finalizar.
          </p>
        </div>
        <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={onOpenAiSettings}>
          <Settings2 className="mr-1.5 h-3.5 w-3.5" /> {ai ? (ai.enabled ? "IA ligada" : "IA desligada") : "Configuração da IA"}
        </Button>
      </div>

      {running ? (
        <div className="space-y-2">
          <p className="text-sm">
            <Loader2 className="mr-1.5 inline h-3.5 w-3.5 animate-spin text-primary" />
            {job!.status === "merging"
              ? "Juntando as sugestões e tirando as repetidas..."
              : done >= job!.blocks_total
                ? "Lida. Juntando as sugestões..."
                : `Lendo a parte ${Math.min(done + 1, job!.blocks_total)} de ${job!.blocks_total} da reunião`}
          </p>
          <Progress value={job!.status === "merging" ? 100 : pct} className="h-2" />
          <div className="flex flex-wrap items-center gap-2">
            <p className="flex-1 text-xs text-muted-foreground">Roda no servidor a cada minuto. Pode fechar a página.</p>
            <Button size="sm" variant="outline" onClick={() => runNow.mutate()} disabled={runNow.isPending}>
              <Zap className="mr-1.5 h-3.5 w-3.5" /> {runNow.isPending ? "Lendo..." : "Continuar agora"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {job?.status === "done" && (
            <p className="flex flex-wrap items-center gap-1.5 text-sm text-success">
              <CheckCircle2 className="h-4 w-4" />
              {job.suggestions ?? 0} {job.suggestions === 1 ? "atividade sugerida" : "atividades sugeridas"}
              {job.replaced ? ` (trocou ${job.replaced} ainda não revisadas)` : ""}.
              <button type="button" onClick={onGoToActivities} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                Revisar em Atividades <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </p>
          )}
          {job?.status === "error" && (
            <p className="flex items-start gap-1.5 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {job.error ?? "A IA não conseguiu terminar."}
            </p>
          )}
          {!aiReady && (
            <p className="flex items-start gap-1.5 text-xs text-warning">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Ligue a IA e salve a chave em Configuração da IA para usar.
            </p>
          )}
          <Button size="sm" onClick={() => setConfirmOpen(true)} disabled={!aiReady || start.isPending}>
            <Sparkles className="mr-1.5 h-3.5 w-3.5" />
            {start.isPending ? "Enviando..." : job ? "Gerar de novo" : "Gerar atividades com IA"}
          </Button>
        </div>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Gerar atividades com IA?</AlertDialogTitle>
            <AlertDialogDescription>
              A IA lê a transcrição desta reunião e sugere as atividades. As sugestões anteriores <strong>ainda não revisadas</strong> são
              trocadas; as que você confirmou ou editou ficam. A IA recebe a transcrição e a lista de projetos e pessoas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => start.mutate()}>Gerar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
