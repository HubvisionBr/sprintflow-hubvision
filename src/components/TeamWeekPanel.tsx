import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, Bug, ChevronDown, ChevronLeft, ChevronRight, FolderKanban, Lock, Search, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { UserAvatar } from "@/components/UserAvatar";
import { statusBadgeColors, statusLabels } from "@/lib/task-constants";
import { planningLabel } from "@/lib/planning";
import {
  assigneeName,
  fetchTeamWeek,
  fetchTeamWeeks,
  filterTasks,
  formatMinutes,
  groupTasks,
  progressOf,
  statusFilters,
  teamTaskKey,
  type GroupBy,
  type StatusFilter,
  type TeamTask,
  type TeamWeek,
} from "@/lib/team-week";
import { cn } from "@/lib/utils";

/** Anel de progresso pequeno (botão flutuante e cabeçalho dos grupos). */
export function ProgressRing({ percent, size = 22 }: { percent: number; size?: number }) {
  const r = (size - 4) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={3} className="stroke-muted" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={3}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c - (c * Math.min(100, percent)) / 100}
        className="stroke-primary transition-[stroke-dashoffset] duration-500"
      />
    </svg>
  );
}

/** Barra de avanço: trecho sólido das concluídas e, depois dele, um trecho claro das que estão em teste (valem meia). */
function Bar({ done, testing, total, className }: { done: number; testing: number; total: number; className?: string }) {
  const solid = total ? (done / total) * 100 : 0;
  const light = total ? ((0.5 * testing) / total) * 100 : 0;
  return (
    <div className={cn("flex h-2 overflow-hidden rounded-full bg-muted", className)}>
      <div className="h-full bg-primary transition-[width] duration-500" style={{ width: `${solid}%` }} />
      <div className="h-full bg-primary/40 transition-[width] duration-500" style={{ width: `${light}%` }} />
    </div>
  );
}

function TaskRow({ task, groupBy, onOpen }: { task: TeamTask; groupBy: GroupBy; onOpen: (t: TeamTask) => void }) {
  const key = teamTaskKey(task);
  const other = groupBy === "person" ? task.project_name ?? "Sem projeto" : task.assignee_id ? assigneeName(task) : "Sem responsável";
  const time =
    task.status === "done" && task.actual_minutes
      ? formatMinutes(task.actual_minutes)
      : task.estimated_minutes
        ? `${task.actual_minutes ? `${formatMinutes(task.actual_minutes)} de ` : ""}${formatMinutes(task.estimated_minutes)}`
        : null;
  const content = (
    <>
      <span className={cn("mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium", statusBadgeColors[task.status])}>
        {statusLabels[task.status] ?? task.status}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm leading-snug", task.status === "done" && "text-muted-foreground line-through decoration-muted-foreground/40")}>
          {key && <span className="mr-1.5 font-mono text-xs text-muted-foreground">{key}</span>}
          {task.kind === "bug" && (
            <Bug className="mr-1 inline h-3.5 w-3.5 align-[-2px] text-destructive" aria-label="Bug" />
          )}
          {task.title}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="truncate">{other}</span>
          {time && <span className="shrink-0 tabular-nums">· {time}</span>}
          {!task.can_open && task.task_number != null && <Lock className="h-3 w-3 shrink-0" aria-label="Só leitura" />}
          {task.task_number == null && <span className="shrink-0 rounded bg-primary/10 px-1 text-[10px] font-medium text-primary">nova</span>}
        </span>
      </span>
    </>
  );
  if (!task.can_open) {
    return (
      <li
        className="flex items-start gap-2.5 rounded-lg px-2 py-2"
        title={task.task_number == null ? "Atividade nova: vira tarefa quando o planning for finalizado" : "Você não participa deste projeto: só leitura"}
      >
        {content}
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(task)}
        className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
        title="Abrir a tarefa no projeto"
      >
        {content}
      </button>
    </li>
  );
}

/** Painel lateral "Semana do time": todas as atividades do planning e o andamento delas. */
export function TeamWeekPanel({ open, onOpenChange, current }: { open: boolean; onOpenChange: (v: boolean) => void; current: TeamWeek | null }) {
  const navigate = useNavigate();
  const [weekId, setWeekId] = useState<string | null>(null);
  const [groupBy, setGroupBy] = useState<GroupBy>("person");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [closed, setClosed] = useState<Set<string>>(new Set());

  // Ao fechar, volta para a semana em andamento.
  useEffect(() => {
    if (!open) setWeekId(null);
  }, [open]);

  const weeksQ = useQuery({
    queryKey: ["team-weeks"],
    queryFn: fetchTeamWeeks,
    enabled: open,
    staleTime: 5 * 60_000,
    meta: { silent: true },
  });
  const otherQ = useQuery({
    queryKey: ["team-week", weekId],
    queryFn: () => fetchTeamWeek(weekId),
    enabled: open && !!weekId && weekId !== current?.id,
    refetchInterval: open ? 60_000 : false,
    meta: { silent: true },
  });

  const week = weekId && weekId !== current?.id ? otherQ.data ?? null : current;
  const weeks = weeksQ.data ?? [];
  const idx = week ? weeks.findIndex((w) => w.id === week.id) : -1;
  const older = idx >= 0 ? weeks[idx + 1] : undefined;
  const newer = idx > 0 ? weeks[idx - 1] : undefined;

  const tasks = useMemo(() => week?.tasks ?? [], [week]);
  const total = progressOf(tasks);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: tasks.length };
    for (const t of tasks) c[t.status] = (c[t.status] ?? 0) + 1;
    return c;
  }, [tasks]);
  const groups = useMemo(() => groupTasks(filterTasks(tasks, status, search), groupBy), [tasks, status, search, groupBy]);

  const toggle = (key: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const openTask = (t: TeamTask) => {
    if (!t.project_id) return;
    onOpenChange(false);
    navigate(`/roadmap?project=${t.project_id}&task=${t.id}`);
  };

  const loading = !!weekId && weekId !== current?.id && otherQ.isLoading;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="space-y-3 border-b px-4 pb-3 pt-4 text-left sm:px-5 sm:pb-4 sm:pt-5">
          <div className="pr-8">
            <SheetTitle className="flex items-center gap-2 text-lg">
              <Users className="h-5 w-5 text-primary" /> Semana do time
            </SheetTitle>
            <SheetDescription className="hidden sm:block">Todas as atividades do planning e o andamento de cada uma.</SheetDescription>
          </div>

          {week && (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => older && setWeekId(older.id)}
                  disabled={!older}
                  className="rounded-md border p-1 text-muted-foreground hover:bg-muted disabled:opacity-40"
                  aria-label="Semana anterior"
                  title="Semana anterior"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <p className="min-w-0 flex-1 truncate text-center text-sm">
                  <span className="font-semibold tabular-nums">{planningLabel(week.week_start, week.week_end)}</span>
                  <span className="text-muted-foreground">
                    {" · "}
                    {week.status === "active" ? "Em andamento" : week.status === "preparing" ? "Em preparação" : "Fechada"}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => newer && setWeekId(newer.id)}
                  disabled={!newer}
                  className="rounded-md border p-1 text-muted-foreground hover:bg-muted disabled:opacity-40"
                  aria-label="Próxima semana"
                  title="Próxima semana"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span>
                    <strong className="tabular-nums">{total.done}</strong> de <strong className="tabular-nums">{total.total}</strong> concluídas{total.testing > 0 && <span className="text-muted-foreground"> · {total.testing} em teste</span>}
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-primary">{total.percent}%</span>
                </div>
                <Bar done={total.done} testing={total.testing} total={total.total} />
                {total.plannedMinutes > 0 && (
                  <p className="text-xs tabular-nums text-muted-foreground">
                    {formatMinutes(total.doneMinutes)} apontadas de {formatMinutes(total.plannedMinutes)} planejadas
                  </p>
                )}
              </div>

              {week.status === "preparing" && (
                <p className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-foreground">
                  O planning desta semana ainda está sendo montado. As atividades novas ganham código quando o Admin finalizar.
                </p>
              )}
              {week.notes?.trim() &&<p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">🎯 {week.notes}</p>}

              <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 sm:mx-0 sm:flex-wrap sm:px-0">
                {statusFilters.map((f) => {
                  const n = counts[f.value] ?? 0;
                  const on = status === f.value;
                  return (
                    <button
                      key={f.value}
                      type="button"
                      onClick={() => setStatus(f.value)}
                      className={cn(
                        "shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs transition-colors",
                        on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary/50",
                        !on && f.value === "blocked" && n > 0 && "border-destructive/40 text-destructive"
                      )}
                    >
                      {f.value === "blocked" && n > 0 && <AlertTriangle className="mr-1 inline h-3 w-3" />}
                      {f.label} <span className="tabular-nums opacity-70">{n}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <div className="flex shrink-0 rounded-lg border p-0.5" role="tablist" aria-label="Agrupar">
                  {(
                    [
                      ["person", "Por pessoa", Users],
                      ["project", "Por projeto", FolderKanban],
                    ] as const
                  ).map(([v, label, Icon]) => (
                    <button
                      key={v}
                      type="button"
                      role="tab"
                      aria-selected={groupBy === v}
                      aria-label={label}
                      title={label}
                      onClick={() => setGroupBy(v)}
                      className={cn(
                        "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                        groupBy === v ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" /> <span className="hidden sm:inline">{label}</span>
                    </button>
                  ))}
                </div>
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar atividade ou pessoa" className="h-8 pl-8 text-sm" />
                </div>
              </div>
            </>
          )}
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          {loading ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Carregando a semana...</p>
          ) : !week ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Ainda não há uma semana do planning em andamento.</p>
          ) : groups.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {tasks.length === 0 ? "Esta semana ainda não tem atividades." : "Nenhuma atividade com esse filtro."}
            </p>
          ) : (
            <div className="space-y-2">
              {groups.map((g) => {
                const isOpen = !closed.has(g.key);
                return (
                  <section key={g.key} className="rounded-xl border bg-card">
                    <button
                      type="button"
                      onClick={() => toggle(g.key)}
                      className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left"
                      aria-expanded={isOpen}
                    >
                      {groupBy === "person" ? (
                        <UserAvatar profile={{ email: g.label, display_name: g.label, avatar_url: g.avatarUrl ?? null }} className="h-7 w-7 text-[10px]" />
                      ) : (
                        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary/10 text-primary">
                          <FolderKanban className="h-4 w-4" />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{g.label}</span>
                        <Bar done={g.progress.done} testing={g.progress.testing} total={g.progress.total} className="mt-1 h-1.5" />
                      </span>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {g.progress.done}/{g.progress.total}
                      </span>
                      <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", !isOpen && "-rotate-90")} />
                    </button>
                    {isOpen && (
                      <ul className="border-t px-1 py-1">
                        {g.tasks.map((t) => (
                          <TaskRow key={t.id} task={t} groupBy={groupBy} onOpen={openTask} />
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
