import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CalendarCheck, CalendarX, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { LOAD_BAR_CLASS, LOAD_TEXT_CLASS, daysOffLabels, loadTone, planningLabel, workWeekDays } from "@/lib/planning";
import { fetchMyWeek, weekTotals, type MyWeekInfo } from "@/lib/my-week";
import { BugBadge, statusBadgeColors, statusLabels } from "@/lib/task-constants";
import { taskKey } from "@/lib/task-key";
import { cn } from "@/lib/utils";
import { estimatedMinutes, formatMinutes } from "@/lib/work-time";

export type WeekTask = {
  id: string;
  title: string;
  status: string;
  project_id: string | null;
  sprint_id: string | null;
  task_number?: number | null;
  estimated_minutes?: number | null;
  estimated_hours?: number | null;
  actual_minutes?: number | null;
  actual_hours?: number | null;
  added_after_sprint_start?: boolean | null;
  kind?: string | null;
};

const STATUS_ORDER = ["blocked", "in_progress", "testing", "backlog", "done"];
const hours = (m: number) => (m ? formatMinutes(m) : "0h");

/**
 * "Minha semana": o plano da semana para a pessoa logada (só leitura). Mostra as tarefas
 * dela na sprint do planning em andamento, a carga e o que entrou sem estar planejado.
 */
export function MyWeek() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const { data: week, isPending: weekPending } = useQuery({
    queryKey: ["my-week", user?.id],
    queryFn: fetchMyWeek,
    enabled: !!user,
    meta: { silent: true },
    retry: false,
  });

  const { data, isPending: tasksPending } = useQuery({
    queryKey: ["my-week-tasks", user?.id, week?.sprint_id],
    enabled: !!user && !!week?.sprint_id,
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("roadmap_items")
        .select("*")
        .eq("sprint_id", week!.sprint_id!)
        .eq("assignee_id", user!.id);
      if (error) throw error;
      const tasks = (rows ?? []) as WeekTask[];
      const projectIds = [...new Set(tasks.map((t) => t.project_id).filter(Boolean))] as string[];
      const { data: projects } = projectIds.length
        ? await supabase.from("projects").select("*").in("id", projectIds)
        : { data: [] };
      return {
        tasks,
        projects: new Map(
          ((projects ?? []) as { id: string; name: string; task_prefix?: string | null }[]).map((p) => [p.id, p])
        ),
      };
    },
  });

  if (weekPending || (week?.sprint_id && tasksPending)) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-36 rounded-xl" />
        <Skeleton className="h-48 rounded-xl" />
      </div>
    );
  }

  return (
    <MyWeekView
      week={week ?? null}
      tasks={data?.tasks ?? []}
      projects={data?.projects ?? new Map()}
      onOpen={(t) => t.project_id && t.sprint_id && navigate(`/sprint-board?project=${t.project_id}&sprint=${t.sprint_id}&task=${t.id}`)}
    />
  );
}

/** A tela de "Minha semana" com os dados já carregados. */
export function MyWeekView({
  week,
  tasks: rawTasks,
  projects,
  onOpen,
}: {
  week: MyWeekInfo | null;
  tasks: WeekTask[];
  projects: Map<string, { name: string; task_prefix?: string | null }>;
  onOpen: (t: WeekTask) => void;
}) {
  const tasks = useMemo(
    () =>
      [...rawTasks].sort(
        (a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || a.title.localeCompare(b.title, "pt-BR")
      ),
    [rawTasks]
  );
  const totals = useMemo(() => weekTotals(tasks), [tasks]);

  if (!week) {
    return (
      <Card className="flex flex-col items-center gap-3 p-10 text-center">
        <CalendarX className="h-8 w-8 text-muted-foreground" />
        <div>
          <p className="font-medium">Ainda não há planning desta semana</p>
          <p className="mt-1 text-sm text-muted-foreground">Quando o Admin finalizar o planning, suas tarefas da semana aparecem aqui.</p>
        </div>
      </Card>
    );
  }

  const available = week.available_minutes ?? 0;
  const tone = loadTone(totals.estimated, available);
  const width = available > 0 ? Math.min(100, (totals.estimated / available) * 100) : totals.estimated > 0 ? 100 : 0;
  const pct = totals.percent;
  // Feriados por data; banco antigo (sem days_off_dates): pelos dias da semana.
  const daysOff = week.days_off_dates
    ? daysOffLabels(week.days_off_dates)
    : workWeekDays(week.week_start)
        .filter((d) => (week.days_off ?? []).includes(d.iso))
        .map((d) => `${d.name.toLowerCase()} ${d.date}`);

  const open = onOpen;

  return (
    <div className="space-y-4">
      <Card className="space-y-4 p-4 md:p-5">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-primary/10 p-2">
            <CalendarCheck className="h-5 w-5 text-primary" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold tabular-nums">Semana {planningLabel(week.week_start, week.week_end)}</h2>
            {week.notes && <p className="text-sm text-muted-foreground">Objetivo: {week.notes}</p>}
            {daysOff.length > 0 && (
              <p className="mt-1 flex flex-wrap gap-1.5 text-xs">
                {daysOff.map((d) => (
                  <span key={d} className="rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-destructive">
                    Sem trabalho: {d}
                  </span>
                ))}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border md:grid-cols-4">
          <div className="bg-card px-4 py-3">
            <div className="font-display text-xl font-semibold tabular-nums leading-none">
              {totals.done}/{totals.total}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Concluídas · {pct}%{totals.testing > 0 && ` · ${totals.testing} em teste`}
            </div>
            <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary" style={{ width: `${totals.total ? (totals.done / totals.total) * 100 : 0}%` }} />
              <div className="h-full bg-primary/40" style={{ width: `${totals.total ? ((0.5 * totals.testing) / totals.total) * 100 : 0}%` }} />
            </div>
          </div>
          <div className="bg-card px-4 py-3">
            <div className={cn("font-display text-xl font-semibold tabular-nums leading-none", LOAD_TEXT_CLASS[tone])}>{hours(totals.estimated)}</div>
            <div className="mt-1 text-xs text-muted-foreground">Estimado de {hours(available)}</div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className={cn("h-full rounded-full", LOAD_BAR_CLASS[tone])} style={{ width: `${width}%` }} />
            </div>
          </div>
          <div className="bg-card px-4 py-3">
            <div className="font-display text-xl font-semibold tabular-nums leading-none">{hours(totals.worked)}</div>
            <div className="mt-1 text-xs text-muted-foreground">Tempo nas concluídas</div>
          </div>
          <div className="bg-card px-4 py-3">
            <div className={cn("font-display text-xl font-semibold tabular-nums leading-none", totals.unplanned ? "text-warning" : "")}>
              {totals.unplanned}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">Não planejadas</div>
          </div>
        </div>
      </Card>

      {tasks.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">Nenhuma tarefa com você nesta semana.</Card>
      ) : (
        <Card className="divide-y overflow-hidden">
          {tasks.map((t) => {
            const project = t.project_id ? projects.get(t.project_id) : undefined;
            const key = taskKey(project?.task_prefix, t.task_number);
            const est = estimatedMinutes(t);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => open(t)}
                className="flex w-full min-w-0 items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex min-w-0 items-center gap-2">
                    {key && <span className="shrink-0 font-mono text-xs text-muted-foreground">{key}</span>}
                    <span className={cn("truncate text-sm font-medium", t.status === "done" && "text-muted-foreground")}>{t.title}</span>
                    <BugBadge kind={t.kind} compact />
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    <span>{project?.name ?? "Projeto"}</span>
                    {est != null && <span className="tabular-nums">· {formatMinutes(est)}</span>}
                    {t.added_after_sprint_start && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-warning/30 bg-warning/10 px-1.5 text-[11px] font-medium text-warning">
                        <Sparkles className="h-3 w-3" /> Não planejada
                      </span>
                    )}
                  </p>
                </div>
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs", statusBadgeColors[t.status])}>
                  {statusLabels[t.status] ?? t.status}
                </span>
              </button>
            );
          })}
        </Card>
      )}
    </div>
  );
}
