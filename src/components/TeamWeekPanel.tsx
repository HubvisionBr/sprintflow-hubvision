import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { endOfWeek } from "date-fns";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Bug, ChevronDown, ChevronLeft, ChevronRight, FolderKanban, Lock, Search, Target, Users, X } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { ReactionBurst } from "@/components/reactions/ReactionBurst";
import { ReactionPicker } from "@/components/reactions/ReactionPicker";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { UserAvatar } from "@/components/UserAvatar";
import { useAuth } from "@/contexts/AuthContext";
import { statusLabels } from "@/lib/task-constants";
import { toIsoDate } from "@/lib/dates";
import { notifyError } from "@/lib/errors";
import {
  buildShow,
  fetchReactionsSummary,
  joinNames,
  markReactionsSeen,
  reactionOf,
  sendReaction,
  type ReactionKey,
  type ReactionsSummary,
  type ReceivedReaction,
  type Show,
} from "@/lib/reactions";
import { planningLabel } from "@/lib/planning";
import {
  assigneeName,
  fetchTeamWeek,
  fetchTeamWeeks,
  filterTasks,
  formatMinutes,
  groupHeadline,
  groupTasks,
  progressOf,
  splitByProject,
  statusFilters,
  teamTaskKey,
  type GroupBy,
  type StatusFilter,
  type TaskGroup,
  type TeamTask,
  type TeamWeek,
} from "@/lib/team-week";
import { cn, parseLocalDate } from "@/lib/utils";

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

/** Cor de cada situação: as mesmas dos selos e das colunas do quadro. */
const statusDot: Record<string, string> = {
  backlog: "border-[1.5px] border-muted-foreground/50",
  in_progress: "bg-info",
  testing: "bg-warning",
  blocked: "bg-destructive",
  done: "bg-success",
};

function StatusDot({ status, className }: { status: string; className?: string }) {
  return <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", statusDot[status] ?? statusDot.backlog, className)} />;
}

/** Uma linha por tarefa: situação (bolinha), título e código. O resto aparece ao passar o mouse. */
function TaskRow({ task, groupBy, onOpen }: { task: TeamTask; groupBy: GroupBy; onOpen: (t: TeamTask) => void }) {
  const key = teamTaskKey(task);
  const isNew = task.task_number == null;
  const who = task.assignee_id ? assigneeName(task) : "Sem responsável";
  const time =
    task.status === "done" && task.actual_minutes
      ? formatMinutes(task.actual_minutes)
      : task.estimated_minutes
        ? `${task.actual_minutes ? `${formatMinutes(task.actual_minutes)} de ` : ""}${formatMinutes(task.estimated_minutes)}`
        : null;
  const hint = [
    statusLabels[task.status] ?? task.status,
    groupBy === "person" ? task.project_name ?? "Sem projeto" : who,
    time,
    isNew ? "Vira tarefa quando o planning for finalizado" : !task.can_open ? "Só leitura: você não participa deste projeto" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const content = (
    <>
      <StatusDot status={task.status} className="mt-1.5" />
      <span className="sr-only">{statusLabels[task.status] ?? task.status}:</span>
      <span className={cn("min-w-0 flex-1 text-sm leading-snug", task.status === "done" && "text-muted-foreground")}>
        {task.kind === "bug" && <Bug className="mr-1 inline h-3.5 w-3.5 align-[-2px] text-destructive" aria-label="Bug" />}
        {task.title}
      </span>
      {groupBy === "project" && (
        <UserAvatar
          profile={{ email: who, display_name: who, avatar_url: task.assignee_avatar_url }}
          className="h-5 w-5 shrink-0 text-[9px]"
        />
      )}
      {isNew ? (
        <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">nova</span>
      ) : (
        <span className="flex shrink-0 items-center gap-1 pt-0.5 text-[11px] tabular-nums text-muted-foreground">
          {!task.can_open && <Lock className="h-3 w-3" aria-label="Só leitura" />}
          {key}
        </span>
      )}
    </>
  );
  const row = "flex w-full items-start gap-2.5 rounded-lg px-2 py-1.5 text-left";
  return (
    <li title={hint}>
      {task.can_open ? (
        <button
          type="button"
          onClick={() => onOpen(task)}
          className={cn(row, "transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
        >
          {content}
        </button>
      ) : (
        <div className={row}>{content}</div>
      )}
    </li>
  );
}

function TaskList({ tasks, groupBy, onOpen }: { tasks: TeamTask[]; groupBy: GroupBy; onOpen: (t: TeamTask) => void }) {
  const rows = (list: TeamTask[]) => (
    <ul>
      {list.map((t) => (
        <TaskRow key={t.id} task={t} groupBy={groupBy} onOpen={onOpen} />
      ))}
    </ul>
  );
  if (groupBy === "project") return rows(tasks);
  return (
    <div className="space-y-2">
      {splitByProject(tasks).map((b) => (
        <div key={b.key}>
          <p className="truncate px-2 pb-0.5 text-xs font-medium text-muted-foreground">{b.label}</p>
          {rows(b.tasks)}
        </div>
      ))}
    </div>
  );
}

/** Pessoa ou projeto: fechado mostra só o avanço e o que está acontecendo agora; clicar abre as tarefas. */
function GroupSection({
  group: g,
  all,
  groupBy,
  me,
  open,
  onToggle,
  showDone,
  onToggleDone,
  onOpenTask,
  praise,
  picker,
}: {
  /** Tarefas que passaram no filtro. */
  group: TaskGroup;
  /** Todas as tarefas do grupo na semana: o avanço não muda com o filtro. */
  all: TeamTask[];
  groupBy: GroupBy;
  me: boolean;
  open: boolean;
  onToggle: () => void;
  /** null = mostra as concluídas direto (filtro ou busca ligados). */
  showDone: boolean | null;
  onToggleDone: () => void;
  onOpenTask: (t: TeamTask) => void;
  /** Elogios que a pessoa recebeu na semana (todos veem). */
  praise: ReactionsSummary["praise"];
  /** Botão de reagir; fica ao lado do botão que abre o grupo, não dentro dele. */
  picker: ReactNode;
}) {
  const p = progressOf(all);
  const headline = groupHeadline(all);
  const done = showDone === null ? [] : g.tasks.filter((t) => t.status === "done");
  const main = showDone === null ? g.tasks : g.tasks.filter((t) => t.status !== "done");
  return (
    <Collapsible open={open} onOpenChange={onToggle} asChild>
      <section className={cn("rounded-xl border bg-card transition-colors", open ? "border-border" : "hover:border-primary/40")}>
        <div className="flex items-center">
          <CollapsibleTrigger className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {groupBy === "person" ? (
              <UserAvatar profile={{ email: g.label, display_name: g.label, avatar_url: g.avatarUrl ?? null }} className="h-9 w-9" />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FolderKanban className="h-4 w-4" />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-2">
                <span className="truncate text-sm font-semibold">{g.label}</span>
                {me && <span className="shrink-0 text-[11px] font-medium text-primary">você</span>}
                <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground" title={p.testing ? `${p.testing} em teste` : undefined}>
                  {p.done} de {p.total}
                </span>
              </span>
              <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                <StatusDot status={headline.status} className="h-1.5 w-1.5" />
                <span className="truncate">{headline.text}</span>
                {praise.length > 0 && (
                  <span className="ml-auto flex shrink-0 items-center gap-1.5 pl-1">
                    {praise.map((r) => {
                      const def = reactionOf(r.reaction);
                      if (!def) return null;
                      return (
                        <span key={r.reaction} className="flex items-center gap-0.5 tabular-nums" title={`${def.label}: ${joinNames(r.from)}`}>
                          <span role="img" aria-label={def.label}>
                            {def.emoji}
                          </span>
                          {r.count > 1 && r.count}
                        </span>
                      );
                    })}
                  </span>
                )}
              </span>
              <Bar done={p.done} testing={p.testing} total={p.total} className="mt-2 h-1.5" />
            </span>
            <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")} />
          </CollapsibleTrigger>
          {picker}
        </div>
        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:animate-none">
          <div className="space-y-2 px-2 pb-3 pt-1 sm:pl-[3.25rem]">
            {main.length > 0 && <TaskList tasks={main} groupBy={groupBy} onOpen={onOpenTask} />}
            {done.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={onToggleDone}
                  aria-expanded={!!showDone}
                  className="rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showDone ? "Ocultar" : "Ver"} {done.length} {done.length === 1 ? "concluída" : "concluídas"}
                </button>
                {showDone && <TaskList tasks={done} groupBy={groupBy} onOpen={onOpenTask} />}
              </>
            )}
          </div>
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}

/** Painel lateral "Semana do time": todas as atividades do planning e o andamento delas. */
export function TeamWeekPanel({
  open,
  onOpenChange,
  current,
  unseen,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  current: TeamWeek | null;
  /** Reações que chegaram para mim e ainda não vi. */
  unseen: ReceivedReaction[];
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [weekId, setWeekId] = useState<string | null>(null);
  const [groupBy, setGroupBy] = useState<GroupBy>("person");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  // Sem filtro, só o grupo da própria pessoa começa aberto. Com filtro ou busca, todos abrem.
  const [toggled, setToggled] = useState<Set<string>>(new Set());
  const [doneShown, setDoneShown] = useState<Set<string>>(new Set());

  // Ao fechar, volta para a semana em andamento.
  useEffect(() => {
    if (!open) setWeekId(null);
  }, [open]);

  const queryClient = useQueryClient();
  const [show, setShow] = useState<Show | null>(null);
  const [lastShow, setLastShow] = useState<Show | null>(null);
  const shown = useRef(new Set<string>());

  // Abriu (ou já estava aberto quando chegou): toca a animação uma vez e marca como vista.
  useEffect(() => {
    if (!open) return;
    const fresh = unseen.filter((r) => !shown.current.has(r.id));
    if (!fresh.length) return;
    const ids = fresh.map((r) => r.id);
    ids.forEach((id) => shown.current.add(id));
    const next = buildShow(fresh);
    setShow(next);
    setLastShow(next);
    markReactionsSeen(ids)
      .then(() =>
        queryClient.setQueryData<ReceivedReaction[]>(["reactions", "unseen", user?.id], (old) => old?.filter((r) => !ids.includes(r.id)))
      )
      // Não gravou: toca de novo na próxima vez que a tela for carregada.
      .catch(() => undefined);
  }, [open, unseen, queryClient, user?.id]);

  useEffect(() => {
    if (open) return;
    setShow(null);
    setLastShow(null);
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

  // Conta até o domingo: o painel mostra a semana também no fim de semana.
  const weekEnd = week ? parseLocalDate(week.week_end) : null;
  const reactionsUntil = weekEnd ? toIsoDate(endOfWeek(weekEnd, { weekStartsOn: 1 })) : null;
  const { data: summary } = useQuery({
    queryKey: ["reactions", "summary", week?.week_start, reactionsUntil],
    queryFn: () => fetchReactionsSummary(week!.week_start, reactionsUntil!),
    enabled: open && !!week && !!reactionsUntil,
    refetchInterval: (q) => (open && q.state.status !== "error" ? 60_000 : false),
    retry: false,
    meta: { silent: true },
  });
  const react = useMutation({
    mutationFn: ({ to, reaction }: { to: string; name: string; reaction: ReactionKey }) => sendReaction(to, reaction),
    onSuccess: (_d, { name, reaction }) => toast.success(`${reactionOf(reaction)?.emoji} enviado. ${name} vai ver ao abrir a Semana do time.`),
    onError: (e) => notifyError(e, "Não foi possível mandar a reação."),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["reactions", "summary"] }),
  });
  // Só dá para reagir na semana de agora, a um colega que recebe reações.
  const canReact = (personId: string) =>
    groupBy === "person" &&
    !!summary &&
    week?.id === current?.id &&
    personId !== "none" &&
    personId !== user?.id &&
    !summary.off.includes(personId);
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
  const filtering = status !== "all" || search.trim() !== "";
  const groups = useMemo(() => groupTasks(filterTasks(tasks, status, search), groupBy, user?.id), [tasks, status, search, groupBy, user?.id]);
  const allByGroup = useMemo(() => new Map(groupTasks(tasks, groupBy).map((g) => [g.key, g.tasks])), [tasks, groupBy]);
  const opensAlone = (key: string) => filtering || key === user?.id;

  // Trocar o filtro recomeça do padrão, senão um grupo fechado antes esconderia o resultado.
  useEffect(() => setToggled(new Set()), [filtering, groupBy]);

  const flip = (set: typeof setToggled) => (key: string) =>
    set((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const toggle = flip(setToggled);
  const toggleDone = flip(setDoneShown);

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
            <SheetDescription className="sr-only">Todas as atividades do planning e o andamento de cada uma.</SheetDescription>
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

              <div
                className="space-y-1.5"
                title={total.plannedMinutes > 0 ? `${formatMinutes(total.doneMinutes)} apontadas de ${formatMinutes(total.plannedMinutes)} planejadas` : undefined}
              >
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span>
                    <strong className="tabular-nums">{total.done}</strong> de <strong className="tabular-nums">{total.total}</strong> concluídas{total.testing > 0 && <span className="text-muted-foreground"> · {total.testing} em teste</span>}
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-primary">{total.percent}%</span>
                </div>
                <Bar done={total.done} testing={total.testing} total={total.total} />
              </div>

              {week.status === "preparing" && (
                <p className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-foreground">
                  O planning desta semana ainda está sendo montado. As atividades novas ganham código quando o Admin finalizar.
                </p>
              )}
              {week.notes?.trim() && (
                <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                  <Target className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-label="Objetivo da semana" />
                  <span className="line-clamp-2" title={week.notes}>{week.notes}</span>
                </p>
              )}

              {/* Os números da semana são também o filtro: clicar de novo volta a mostrar tudo. */}
              <div className="grid grid-cols-5 gap-1" role="group" aria-label="Filtrar por situação">
                {statusFilters
                  .filter((f) => f.value !== "all")
                  .map((f) => {
                    const n = counts[f.value] ?? 0;
                    const on = status === f.value;
                    return (
                      <button
                        key={f.value}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setStatus(on ? "all" : f.value)}
                        className={cn(
                          "min-w-0 rounded-lg px-1 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-2",
                          on ? "bg-primary/10" : "hover:bg-muted"
                        )}
                      >
                        <span
                          className={cn(
                            "flex items-center gap-1.5 font-display text-lg font-semibold leading-tight tabular-nums",
                            on ? "text-primary" : f.value === "blocked" && n > 0 ? "text-destructive" : n === 0 && "text-muted-foreground"
                          )}
                        >
                          {n}
                          <StatusDot status={f.value} />
                        </span>
                        <span className="block truncate text-[11px] text-muted-foreground sm:text-xs">{f.label}</span>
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
                  <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar atividade ou pessoa" className="h-8 pl-8 pr-8 text-sm" />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      aria-label="Limpar busca"
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          {lastShow && (
            <div role="status" className="mb-2 flex items-center gap-2 rounded-xl bg-primary/10 px-3 py-2 text-sm motion-safe:animate-fade-up">
              <span aria-hidden>{lastShow.reactions.map((r) => r.emoji).join(" ")}</span>
              <span className="min-w-0 flex-1 truncate font-medium">{lastShow.caption}</span>
              <button
                type="button"
                onClick={() => setShow({ ...lastShow })}
                className="shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Ver de novo
              </button>
            </div>
          )}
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
              {groups.map((g) => (
                <GroupSection
                  key={g.key}
                  group={g}
                  all={allByGroup.get(g.key) ?? g.tasks}
                  groupBy={groupBy}
                  me={groupBy === "person" && g.key === user?.id}
                  open={opensAlone(g.key) !== toggled.has(g.key)}
                  onToggle={() => toggle(g.key)}
                  showDone={filtering ? null : doneShown.has(g.key)}
                  onToggleDone={() => toggleDone(g.key)}
                  onOpenTask={openTask}
                  praise={groupBy === "person" ? (summary?.praise ?? []).filter((r) => r.receiver_id === g.key) : []}
                  picker={
                    canReact(g.key) && (
                      <ReactionPicker
                        name={g.label}
                        sentToday={summary?.sent_today[g.key] ?? 0}
                        onSend={(reaction) => react.mutate({ to: g.key, name: g.label, reaction })}
                        className="mr-2"
                      />
                    )
                  }
                />
              ))}
            </div>
          )}
        </div>
        {show && <ReactionBurst show={show} onDone={() => setShow(null)} />}
      </SheetContent>
    </Sheet>
  );
}
