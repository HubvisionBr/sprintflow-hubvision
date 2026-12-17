import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Flag, Info } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { profileLabel } from "@/hooks/useProfiles";
import { notifyError } from "@/lib/errors";
import {
  PLANNING_QUERY_KEYS,
  computeLoads,
  draftIssues,
  finalizePlanning,
  isIncluded,
  projectJoins,
  planningLabel,
} from "@/lib/planning";
import { SPRINT_QUERY_KEYS, datesOverlap, fetchTeamSprints, isSprintClosed } from "@/lib/team-sprints";
import { formatMinutes } from "@/lib/work-time";
import type { PlanningData } from "@/components/planning/planning-context";

/** Confere tudo e finaliza: resumo do que vai acontecer, pendências e avisos. */
export function FinalizePlanningDialog({
  data,
  open,
  onOpenChange,
}: {
  data: PlanningData;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { planning, drafts } = data;

  const summary = useMemo(() => {
    const inc = drafts.filter(isIncluded);
    const pending = inc.filter((d) => draftIssues(d, data.membersByProject, data.participants).length > 0);
    const projects = new Set(inc.map((d) => d.project_id).filter(Boolean) as string[]);
    const adjustments = new Map(data.adjustments.map((a) => [a.user_id, a.available_minutes]));
    const loads = computeLoads(inc, data.capacities, planning, adjustments);
    return {
      created: inc.filter((d) => d.kind === "new").length,
      pulled: inc.filter((d) => d.kind === "existing").length,
      carried: inc.filter((d) => d.kind === "carryover").length,
      toBacklog: drafts.filter((d) => d.kind === "carryover" && !isIncluded(d)).length,
      pending: pending.length,
      joins: projectJoins(inc, data.membersByProject),
      projects,
      people: loads.length,
      over: loads.filter((l) => l.tone === "over"),
      minutes: inc.reduce((s, d) => s + (d.estimated_minutes ?? 0), 0),
    };
  }, [drafts, data, planning]);

  // Sprints de projeto ainda abertas nos mesmos projetos e datas: as tarefas delas ficam onde estão.
  const { data: sprints = [] } = useQuery({ queryKey: ["team-sprints"], queryFn: fetchTeamSprints, enabled: open });
  const openProjectSprints = useMemo(
    () =>
      sprints.filter(
        (s) =>
          !isSprintClosed(s) &&
          s.id !== planning.sprint_id &&
          datesOverlap(s.start_date, s.end_date, planning.week_start, planning.week_end) &&
          s.project_ids.some((p) => summary.projects.has(p))
      ),
    [sprints, planning, summary.projects]
  );

  const finalize = useMutation({
    mutationFn: () => finalizePlanning(planning.id),
    onSuccess: (r) => {
      for (const key of [...PLANNING_QUERY_KEYS, ...SPRINT_QUERY_KEYS, ["team-sprints-progress"], ["notifications"]]) {
        queryClient.invalidateQueries({ queryKey: key });
      }
      const total = r.created + r.pulled + r.carried;
      toast.success(
        `Planning finalizado: ${total} ${total === 1 ? "tarefa" : "tarefas"} na semana ${planningLabel(planning.week_start, planning.week_end)}. ${r.people} ${
          r.people === 1 ? "pessoa avisada" : "pessoas avisadas"
        }${r.joined ? `, ${r.joined} ${r.joined === 1 ? "entrada" : "entradas"} em projetos` : ""}.`
      );
      onOpenChange(false);
    },
    onError: (e) => notifyError(e),
  });

  const total = summary.created + summary.pulled + summary.carried;
  const rows = [
    { label: "Tarefas novas", value: summary.created },
    { label: "Puxadas do backlog", value: summary.pulled },
    { label: "Pendências da semana anterior", value: summary.carried },
    { label: "Pendências que voltam ao backlog", value: summary.toBacklog },
  ];

  return (
    <Dialog open={open} onOpenChange={(v) => !finalize.isPending && onOpenChange(v)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flag className="h-5 w-5 text-primary" /> Finalizar planning
          </DialogTitle>
          <DialogDescription>
            Semana {planningLabel(planning.week_start, planning.week_end)}. Cria a sprint "Semana {planningLabel(planning.week_start, planning.week_end)}", as tarefas e avisa cada pessoa
            no sino e por e-mail. Não dá para desfazer.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border">
            {rows.map((r) => (
              <div key={r.label} className="bg-card px-3 py-2.5">
                <div className="font-display text-xl font-semibold tabular-nums leading-none">{r.value}</div>
                <div className="mt-1 text-xs text-muted-foreground">{r.label}</div>
              </div>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            {total} {total === 1 ? "tarefa" : "tarefas"} para {summary.people} {summary.people === 1 ? "pessoa" : "pessoas"} em{" "}
            {summary.projects.size} {summary.projects.size === 1 ? "projeto" : "projetos"}
            {summary.minutes > 0 && `, ~${formatMinutes(summary.minutes)} estimadas`}.
          </p>

          {summary.pending > 0 && (
            <p className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {summary.pending} {summary.pending === 1 ? "atividade está" : "atividades estão"} sem título, projeto ou responsável, ou são sugestões da IA ainda a revisar. Resolva antes de
                finalizar.
              </span>
            </p>
          )}
          {total === 0 && (
            <p className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Nenhuma atividade para a semana.
            </p>
          )}
          {summary.joins.length > 0 && (
            <div className="flex items-start gap-2 rounded-md border border-info/30 bg-info/5 px-3 py-2 text-sm text-info">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p>Entram em projetos de que ainda não participam:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs">
                  {summary.joins.map((j) => (
                    <li key={`${j.userId}-${j.projectId}`}>
                      {profileLabel(data.profileIndex.get(j.userId))} → {data.projectName.get(j.projectId) ?? "Projeto"}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          {summary.over.length > 0 && (
            <p className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/5 px-3 py-2 text-sm text-warning">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Acima das horas disponíveis: {summary.over.map((l) => profileLabel(data.profileIndex.get(l.userId))).join(", ")}. Dá para finalizar
                assim mesmo.
              </span>
            </p>
          )}
          {openProjectSprints.length > 0 && (
            <div className="flex items-start gap-2 rounded-md border border-info/30 bg-info/5 px-3 py-2 text-sm text-info">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p>Estes projetos ainda têm sprint própria aberta nesta semana. As tarefas delas continuam lá:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs">
                  {openProjectSprints.slice(0, 5).map((s) => (
                    <li key={s.id}>{s.title}</li>
                  ))}
                  {openProjectSprints.length > 5 && <li>e mais {openProjectSprints.length - 5}</li>}
                </ul>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={finalize.isPending}>
            Voltar
          </Button>
          <Button onClick={() => finalize.mutate()} disabled={summary.pending > 0 || total === 0 || finalize.isPending}>
            <CheckCircle2 className="mr-1.5 h-4 w-4" />
            {finalize.isPending ? "Finalizando..." : "Finalizar planning"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
