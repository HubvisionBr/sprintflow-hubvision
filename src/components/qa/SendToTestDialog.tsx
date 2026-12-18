import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, UserCheck, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { MinutesInput } from "@/components/MinutesInput";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { QA_ANSWER_MIN, isAnswered, qaQuestions, readQaBrief, type QaBrief } from "@/lib/qa-brief";
import { TaskClockHint } from "@/components/TaskClockHint";
import { clockPrefill, fetchTaskClock } from "@/lib/task-clock";
import { parseMinutesInput } from "@/lib/work-time";
import type { TestMode } from "@/lib/qa";
import { cn } from "@/lib/utils";

/**
 * Sem actual_minutes, a pessoa aceitou o relógio e o banco preenche (ou, ao passar para o QA,
 * fica o tempo que já estava). Sem qa_brief: teste próprio.
 */
export type TestPatch = { status: "testing"; test_mode: TestMode; actual_minutes?: number; qa_brief?: QaBrief };

/**
 * Enviar para teste: primeiro a pessoa diz quem vai testar. Ela mesma: só confirma o tempo gasto,
 * testa e conclui sozinha. O QA: responde 4 perguntas e confirma o tempo. Se a atividade já foi
 * reprovada pelo QA, volta para o QA: as respostas anteriores voltam preenchidas e o motivo
 * aparece no topo. handoff: já está em Testando com a própria pessoa e vai passar para o QA
 * (só as perguntas; o tempo já foi informado).
 */
export function SendToTestDialog({
  task,
  loading,
  handoff = false,
  onClose,
  onConfirm,
}: {
  /** Sem id: atividade ainda não gravada. minutes: tempo já digitado na tela de onde veio. */
  task: { id: string | null; title: string; minutes?: number | null } | null;
  loading?: boolean;
  handoff?: boolean;
  onClose: () => void;
  onConfirm: (patch: TestPatch) => void;
}) {
  const [mode, setMode] = useState<TestMode | null>(handoff ? "qa" : null);
  const [answers, setAnswers] = useState<QaBrief>({});
  const [minutes, setMinutes] = useState("");
  const [tried, setTried] = useState(false);

  // Sempre o que está no banco agora: as listas não trazem as respostas nem a reprovação.
  const { data: saved, isFetching, isError, refetch } = useQuery({
    queryKey: ["qa-brief", task && (task.id ?? "new")],
    enabled: !!task,
    staleTime: 0,
    gcTime: 0,
    // Não troca o que a pessoa está digitando.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      if (!task!.id) return { brief: {}, minutes: task!.minutes ?? null, rejected: false, reason: null, clock: null };
      const [{ data, error }, clock] = await Promise.all([
        supabase.from("roadmap_items").select("*").eq("id", task!.id).single(),
        // Se o relógio falhar, a pessoa informa os minutos como sempre.
        fetchTaskClock(task!.id).catch(() => null),
      ]);
      if (error) throw error;
      // Tempo digitado na tela anterior e ainda não gravado vale mais que o relógio.
      const typed = task!.minutes != null && task!.minutes !== data.actual_minutes;
      return {
        brief: readQaBrief(data.qa_brief),
        minutes: task!.minutes ?? data.actual_minutes ?? null,
        rejected: (data.qa_reject_count ?? 0) > 0,
        reason: data.qa_last_reject_reason,
        clock: typed ? null : clock,
      };
    },
  });

  useEffect(() => {
    if (!saved) return;
    // "O que foi corrigido" é de cada reprovação: nunca vem da volta anterior.
    setAnswers({ ...saved.brief, fixed: undefined });
    setMinutes(clockPrefill(saved.clock) || (saved.minutes ? String(saved.minutes) : ""));
    // Reprovada pelo QA volta para o QA.
    setMode(handoff || saved.rejected ? "qa" : null);
    setTried(false);
  }, [saved, handoff]);

  const forcedQa = handoff || !!saved?.rejected;
  const toQa = mode === "qa";
  const questions = toQa ? qaQuestions(!!saved?.rejected) : [];
  const parsed = parseMinutesInput(minutes);
  const missing = questions.filter((q) => !isAnswered(answers[q.key]));
  const minutesOk = handoff || (parsed != null && parsed > 0);
  const valid = mode !== null && missing.length === 0 && minutesOk;

  const confirm = () => {
    if (!mode) return;
    setTried(true);
    if (!valid) {
      if (missing.length) document.getElementById(`qa-${missing[0].key}`)?.focus();
      return;
    }
    const fromClock = clockPrefill(saved?.clock);
    const time = handoff || (fromClock && minutes === fromClock) ? {} : { actual_minutes: parsed! };
    if (!toQa) {
      onConfirm({ status: "testing", test_mode: "self", ...time });
      return;
    }
    const qa_brief: QaBrief = {};
    for (const q of questions) qa_brief[q.key] = answers[q.key]!.trim();
    onConfirm({ status: "testing", test_mode: "qa", ...time, qa_brief });
  };

  const choose = (m: TestMode) => {
    setMode(m);
    setTried(false);
  };

  return (
    <Dialog open={!!task} onOpenChange={(v) => !v && !loading && onClose()}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{handoff ? "Passar para o QA" : "Enviar para teste"}</DialogTitle>
          <DialogDescription>
            {mode === null
              ? <>Quem vai testar &quot;{task?.title}&quot;?</>
              : toQa
                ? <>Conte ao QA o que testar em &quot;{task?.title}&quot;. As 4 respostas são obrigatórias.</>
                : <>Você testa &quot;{task?.title}&quot;. Deu tudo certo? Você mesmo conclui.</>}
          </DialogDescription>
        </DialogHeader>

        {isError ? (
          <div className="space-y-3 py-8 text-center text-sm text-muted-foreground">
            <p>Não foi possível carregar a atividade.</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Tentar de novo
            </Button>
          </div>
        ) : isFetching || !saved ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Carregando" />
          </div>
        ) : mode === null ? (
          <div className="grid gap-3 py-1 sm:grid-cols-2">
            {(
              [
                ["self", UserCheck, "Eu mesmo consigo testar", "Você testa e, se estiver tudo certo, conclui. Sem perguntas: só o tempo gasto."],
                ["qa", Users, "Precisa do QA", "Você responde 4 perguntas e o QA testa e aprova."],
              ] as const
            ).map(([m, Icon, title, text]) => (
              <button
                key={m}
                type="button"
                onClick={() => choose(m)}
                className="flex flex-col items-start gap-1.5 rounded-lg border border-border p-4 text-left transition-colors hover:border-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon className="h-5 w-5 text-primary" />
                <span className="font-semibold">{title}</span>
                <span className="text-xs text-muted-foreground">{text}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="-mx-1 space-y-4 overflow-y-auto px-1 pb-1">
            {!forcedQa && (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
                <span>
                  Quem testa: <strong>{toQa ? "o QA" : "você mesmo"}</strong>
                </span>
                <Button variant="link" size="sm" className="h-auto p-0" onClick={() => choose(toQa ? "self" : "qa")}>
                  Trocar
                </Button>
              </div>
            )}
            {saved.rejected && saved.reason && (
              <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm">
                <p className="font-semibold text-warning">Motivo da reprovação</p>
                <p className="mt-1 whitespace-pre-wrap break-words">{saved.reason}</p>
              </div>
            )}
            {questions.map((q, i) => {
              const error = tried && !isAnswered(answers[q.key]);
              return (
                <div key={q.key} className="space-y-1.5">
                  <Label htmlFor={`qa-${q.key}`}>
                    {i + 1}. {q.question}
                  </Label>
                  <Textarea
                    id={`qa-${q.key}`}
                    rows={q.rows}
                    maxLength={2000}
                    value={answers[q.key] ?? ""}
                    onChange={(e) => setAnswers((old) => ({ ...old, [q.key]: e.target.value }))}
                    placeholder={q.placeholder}
                    aria-invalid={error}
                    className="min-h-0 text-sm aria-[invalid=true]:border-destructive"
                  />
                  {error && (
                    <p className="text-xs text-destructive">Responda com pelo menos {QA_ANSWER_MIN} letras.</p>
                  )}
                </div>
              );
            })}
            {!handoff && (
              <div className={cn("space-y-1.5", toQa && "border-t border-border/70 pt-4")}>
                <Label htmlFor="qa-minutes">Tempo total gasto (minutos)</Label>
                <MinutesInput id="qa-minutes" value={minutes} onChange={setMinutes} />
                <TaskClockHint clock={saved.clock} />
                {tried && !(parsed && parsed > 0) && (
                  <p className="text-xs text-destructive">Informe quantos minutos você gastou.</p>
                )}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            Cancelar
          </Button>
          {mode !== null && (
            <Button onClick={confirm} disabled={loading || isFetching || !saved}>
              {loading ? "Enviando..." : toQa ? "Enviar para o QA" : "Vou testar"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
