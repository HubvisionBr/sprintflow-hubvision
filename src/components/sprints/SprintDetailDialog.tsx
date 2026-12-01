import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ArrowUpRight, CalendarRange, Lock, Target } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useProfileMap } from "@/hooks/useProfiles";
import { cn, parseLocalDate } from "@/lib/utils";
import { statusBadgeColors, statusLabels } from "@/lib/task-constants";
import { taskKey } from "@/lib/task-key";
import { PHASE_CLASS, PHASE_LABEL, sprintPhase, type TeamSprint } from "@/lib/team-sprints";

type Task = {
  id: string;
  title: string;
  status: string;
  project_id: string | null;
  assignee_id: string | null;
  task_number: number | null;
};

const statusRank: Record<string, number> = { blocked: 0, in_progress: 1, testing: 2, backlog: 3, done: 4 };

const longDate = (d: string) => (parseLocalDate(d) ? format(parseLocalDate(d)!, "dd 'de' MMM", { locale: ptBR }) : d);

/** Detalhe da sprint da equipe: projetos e, em cada um, as tarefas que fazem parte dela. */
export function SprintDetailDialog({ sprint, onOpenChange }: { sprint: TeamSprint | null; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const profileMap = useProfileMap();
  const open = !!sprint;

  const { data, isPending } = useQuery({
    queryKey: ["sprint-detail", sprint?.id],
    enabled: open,
    queryFn: async () => {
      const [tasksRes, projectsRes] = await Promise.all([
        supabase
          .from("roadmap_items")
          .select("id, title, status, project_id, assignee_id, task_number")
          .eq("sprint_id", sprint!.id),
        supabase.from("projects").select("*").in("id", sprint!.project_ids),
      ]);
      if (tasksRes.error) throw tasksRes.error;
      if (projectsRes.error) throw projectsRes.error;
      return {
        tasks: (tasksRes.data ?? []) as Task[],
        projects: (projectsRes.data ?? []) as { id: string; name: string; task_prefix?: string | null }[],
      };
    },
  });

  const groups = useMemo(() => {
    if (!sprint || !data) return [];
    const byProject = new Map(data.projects.map((p) => [p.id, p]));
    return sprint.project_ids
      .map((pid) => {
        const project = byProject.get(pid) ?? null;
        const tasks = data.tasks
          .filter((t) => t.project_id === pid)
          .sort((a, b) => (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9));
        const done = tasks.filter((t) => t.status === "done").length;
        return { pid, project, tasks, done, pct: tasks.length ? Math.round((done / tasks.length) * 100) : 0 };
      })
      .sort((a, b) => (a.project ? 0 : 1) - (b.project ? 0 : 1) || (a.project?.name ?? "").localeCompare(b.project?.name ?? ""));
  }, [sprint, data]);

  const phase = sprint ? sprintPhase(sprint) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[680px]">
        <DialogHeader className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 pr-8">
            <DialogTitle className="text-xl">{sprint?.title}</DialogTitle>
            {phase && (
              <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", PHASE_CLASS[phase])}>
                {PHASE_LABEL[phase]}
              </span>
            )}
          </div>
          <DialogDescription className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <CalendarRange className="h-4 w-4" />
              {sprint && `${longDate(sprint.start_date)} a ${longDate(sprint.end_date)}`}
            </span>
            <span>
              {sprint?.project_ids.length} {sprint?.project_ids.length === 1 ? "projeto" : "projetos"}
            </span>
          </DialogDescription>
          {sprint?.goal && (
            <p className="flex items-start gap-1.5 rounded-md bg-muted/60 px-3 py-2 text-sm">
              <Target className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              {sprint.goal}
            </p>
          )}
        </DialogHeader>

        {isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-28 rounded-xl" />
          </div>
        ) : (
          <div className="space-y-4">
            {groups.map((g) =>
              g.project ? (
                <section key={g.pid} className="rounded-xl border bg-card">
                  <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
                    <div className="min-w-0">
                      <h4 className="truncate font-semibold">{g.project.name}</h4>
                      <p className="text-xs text-muted-foreground">
                        {g.done} de {g.tasks.length} {g.tasks.length === 1 ? "tarefa concluída" : "tarefas concluídas"}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex w-28 items-center gap-2">
                        <Progress value={g.pct} className="h-1.5" />
                        <span className="w-8 text-right text-xs tabular-nums text-muted-foreground">{g.pct}%</span>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          onOpenChange(false);
                          navigate(`/sprint-board?project=${g.pid}&sprint=${sprint!.id}`);
                        }}
                      >
                        Abrir quadro <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </header>
                  {g.tasks.length === 0 ? (
                    <p className="px-4 py-4 text-sm text-muted-foreground">Nenhuma tarefa deste projeto na sprint ainda.</p>
                  ) : (
                    <ul className="max-h-64 divide-y overflow-y-auto">
                      {g.tasks.map((t) => {
                        const key = taskKey(g.project?.task_prefix, t.task_number);
                        const who = t.assignee_id ? profileMap.get(t.assignee_id)?.split("@")[0] : null;
                        return (
                          <li key={t.id}>
                            <button
                              type="button"
                              onClick={() => {
                                onOpenChange(false);
                                navigate(`/sprint-board?project=${g.pid}&sprint=${sprint!.id}&task=${t.id}`);
                              }}
                              className="flex w-full min-w-0 items-center gap-3 px-4 py-2 text-left text-sm transition-colors hover:bg-muted/50"
                            >
                              {key && <span className="shrink-0 font-mono text-xs text-muted-foreground">{key}</span>}
                              <span className={cn("min-w-0 flex-1 truncate", t.status === "done" && "text-muted-foreground line-through")}>
                                {t.title}
                              </span>
                              {who && <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{who}</span>}
                              <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs", statusBadgeColors[t.status])}>
                                {statusLabels[t.status] ?? t.status}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              ) : (
                <section key={g.pid} className="flex items-center gap-2 rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
                  <Lock className="h-4 w-4" /> Um projeto de que você não participa também está nesta sprint.
                </section>
              )
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
