import { useMemo, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO, subDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  AlertTriangle,
  Ban,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsUp,
  Hourglass,
  Inbox,
  ListTodo,
  PlayCircle,
  Search,
  X,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MyWeek } from "@/components/MyWeek";
import { cn } from "@/lib/utils";
import { PartialDoneBadge } from "@/components/qa/PartialDoneBadge";
import { PlanBadge } from "@/components/PlanBadge";
import { TopBadge } from "@/components/TopBadge";
import { planOf } from "@/lib/plan-origin";
import { BugBadge, priorityColors, priorityLabels, statusBadgeColors, statusLabels } from "@/lib/task-constants";
import { staleDays } from "@/lib/task-key";
import { useClockById } from "@/hooks/useLiveClocks";
import { ClockBadge, ClockToggle } from "@/components/TaskClockHint";
import { formatMinutes } from "@/lib/work-time";
import { planningLabel } from "@/lib/planning";
import { fetchInbox, inboxOrigin, type InboxItem } from "@/lib/inbox";
import { profileLabel, useProfiles } from "@/hooks/useProfiles";
import {
  blockedForLabel,
  fetchOpenImpedimentsByItems,
  impedimentCategoryLabel,
  type Impediment,
} from "@/lib/impediments";
import {
  filterMyTasks,
  groupMyTasks,
  matchesSearch,
  myTaskHref,
  myTaskKey,
  paginate,
  showsPriority,
  type MyProject,
  type MySection,
  type MyTask,
} from "@/lib/my-tasks";

type PlannedDraft = {
  id: string;
  planning_id: string;
  week_start: string;
  week_end: string;
  kind: string;
  task_id: string | null;
  title: string;
  project_id: string | null;
  project_name: string | null;
  estimated_minutes: number | null;
  priority: string;
};

type Lookup = {
  projects: Map<string, MyProject>;
  sprints: Map<string, string>;
  /** Impedimento aberto das tarefas impedidas. */
  impediments: Map<string, Impediment>;
};

type Filter = "all" | MySection;

const PAGE_SIZE = 10;

/**
 * Minhas tarefas: tudo que está com você, de todos os projetos, numa tela só. No topo, a
 * contagem de cada situação (clicar filtra); embaixo, uma seção por situação, de 10 em 10.
 * Também aparecem os itens do Backlog sem projeto com você e o que o planning em
 * preparação já reservou para você.
 */
export default function MyTasks() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("aba") === "semana" ? "semana" : "comigo";
  const { data: profiles = [] } = useProfiles();

  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [projectId, setProjectId] = useState("all");

  const { data, isPending, isError } = useQuery({
    queryKey: ["my-tasks", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const weekAgo = subDays(new Date(), 7).toISOString();
      // "*": funciona antes e depois das migrations (chave, datas do fluxo e tipo).
      const [openRes, doneRes] = await Promise.all([
        supabase
          .from("roadmap_items")
          .select("*")
          // Sem responsável, o relógio conta para quem criou: em Fazendo, ela aparece aqui também.
          .or(`assignee_id.eq.${user!.id},and(assignee_id.is.null,user_id.eq.${user!.id},status.eq.in_progress)`)
          .neq("status", "done")
          .limit(500),
        supabase
          .from("roadmap_items")
          .select("*")
          .eq("assignee_id", user!.id)
          .eq("status", "done")
          // Pela data em que foi concluída: "updated_at" muda com qualquer ajuste (ex.: a
          // transferência de dados de uma conta) e trazia centenas de tarefas antigas.
          .gte("completed_at", weekAgo)
          .order("completed_at", { ascending: false })
          .limit(300),
      ]);
      if (openRes.error) throw openRes.error;
      if (doneRes.error) throw doneRes.error;
      const tasks = [...(openRes.data ?? []), ...(doneRes.data ?? [])] as MyTask[];

      const projectIds = [...new Set(tasks.map((t) => t.project_id).filter(Boolean))] as string[];
      const sprintIds = [...new Set(tasks.map((t) => t.sprint_id).filter(Boolean))] as string[];
      const [projectsRes, sprintsRes] = await Promise.all([
        projectIds.length ? supabase.from("projects").select("*").in("id", projectIds) : Promise.resolve({ data: [], error: null }),
        sprintIds.length ? supabase.from("sprints").select("id, title").in("id", sprintIds) : Promise.resolve({ data: [], error: null }),
      ]);
      if (projectsRes.error) throw projectsRes.error;
      if (sprintsRes.error) throw sprintsRes.error;
      const blockedIds = tasks.filter((t) => t.status === "blocked").map((t) => t.id);
      const impediments = blockedIds.length ? await fetchOpenImpedimentsByItems(blockedIds) : new Map<string, Impediment>();
      const lookup: Lookup = {
        impediments,
        projects: new Map(((projectsRes.data ?? []) as MyProject[]).map((p) => [p.id, p])),
        sprints: new Map(((sprintsRes.data ?? []) as { id: string; title: string }[]).map((s) => [s.id, s.title])),
      };
      return { tasks, lookup };
    },
  });

  // Backlog sem projeto: a mesma lista da tela (cache compartilhado), só os itens com você.
  const { data: inboxAll = [] } = useQuery({
    queryKey: ["inbox-items"],
    queryFn: fetchInbox,
    enabled: !!user,
    meta: { silent: true },
    retry: false,
  });
  // Planning em preparação: o que já foi reservado para você (antes da migration: nada).
  const { data: plannedAll = [] } = useQuery({
    queryKey: ["my-planned-drafts", user?.id],
    enabled: !!user,
    meta: { silent: true },
    retry: false,
    queryFn: async () => {
      const { data: rows, error } = await supabase.rpc("my_planned_drafts");
      if (error) throw error;
      return (rows ?? []) as PlannedDraft[];
    },
  });

  const lookup = data?.lookup;
  const projects = useMemo(() => lookup?.projects ?? new Map<string, MyProject>(), [lookup]);
  const nameOf = (id: string | null) => (id ? profileLabel(profiles.find((p) => p.id === id), "Alguém") : null);

  const groups = useMemo(() => {
    const tasks = data ? filterMyTasks(data.tasks, data.lookup.projects, { search, projectId }) : [];
    return groupMyTasks(tasks);
  }, [data, search, projectId]);

  const inbox = useMemo(
    () =>
      projectId === "all"
        ? inboxAll.filter((i) => i.assignee_id === user?.id && matchesSearch(search, [i.title, i.description]))
        : [],
    [inboxAll, user?.id, search, projectId],
  );

  const planned = useMemo(() => {
    // A tarefa já existente que o planning só vai puxar já aparece nas seções de cima.
    const mine = new Set(data?.tasks.map((t) => t.id) ?? []);
    return plannedAll.filter(
      (d) =>
        !(d.task_id && mine.has(d.task_id)) &&
        (projectId === "all" || d.project_id === projectId) &&
        matchesSearch(search, [d.title, d.project_name]),
    );
  }, [plannedAll, data, search, projectId]);

  const counts: Record<MySection, number> = {
    top: groups.top.length,
    overdue: groups.overdue.length,
    blocked: groups.blocked.length,
    doing: groups.doing.length,
    todo: groups.todo.length,
    inbox: inbox.length,
    planned: planned.length,
    done: groups.done.length,
  };
  const pending = counts.top + counts.overdue + counts.blocked + counts.doing + counts.todo;
  const hasFilters = !!search.trim() || projectId !== "all";
  const show = (s: MySection) => (filter === "all" || filter === s) && counts[s] > 0;
  const nothing = (Object.keys(counts) as MySection[]).every((s) => !show(s));

  // Projetos para o filtro: os das suas tarefas, por nome.
  const projectOptions = useMemo(
    () => [...projects.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    [projects],
  );

  const open = (t: MyTask) => {
    const href = myTaskHref(t, t.project_id ? projects.get(t.project_id) : undefined);
    if (href) navigate(href);
  };

  const chips: { key: Filter; label: string; icon: LucideIcon; tone?: string; hideWhenZero?: boolean }[] = [
    { key: "top", label: "Urgentes", icon: ChevronsUp, tone: "text-destructive", hideWhenZero: true },
    { key: "overdue", label: "Atrasadas", icon: AlertTriangle, tone: "text-destructive", hideWhenZero: true },
    { key: "blocked", label: "Impedidas", icon: Ban, tone: "text-destructive", hideWhenZero: true },
    { key: "doing", label: "Em andamento", icon: PlayCircle, tone: "text-info" },
    { key: "todo", label: "A fazer", icon: ListTodo, tone: "text-primary" },
    { key: "inbox", label: "Sem projeto", icon: Inbox, tone: "text-warning", hideWhenZero: true },
    { key: "planned", label: "Previstas no planning", icon: CalendarClock, tone: "text-info", hideWhenZero: true },
    { key: "done", label: "Concluídas (7 dias)", icon: CheckCircle2, tone: "text-success" },
  ];

  return (
    <AppLayout>
      {/* Espaço embaixo: o botão "Semana do time" não cobre a última linha. */}
      <div className="space-y-5 pb-20">
        <PageHeader
          title="Minhas tarefas"
          description={
            data
              ? pending
                ? `${pending} ${pending === 1 ? "tarefa pendente" : "tarefas pendentes"} com você, em todos os projetos.`
                : "Nenhuma tarefa pendente com você."
              : "Tudo que está com você, em todos os projetos."
          }
        />

        <Tabs
          value={tab}
          onValueChange={(v) => setSearchParams(v === "semana" ? { aba: "semana" } : {}, { replace: true })}
        >
          <TabsList>
            <TabsTrigger value="comigo">Tudo comigo</TabsTrigger>
            <TabsTrigger value="semana">Minha semana</TabsTrigger>
          </TabsList>
          <TabsContent value="semana" className="mt-4">
            <MyWeek />
          </TabsContent>
          <TabsContent value="comigo" className="mt-4 space-y-4">
            {isError ? (
              <Card className="p-6 text-center text-sm text-destructive">Não foi possível carregar suas tarefas.</Card>
            ) : isPending ? (
              <div className="space-y-4" aria-busy="true" aria-label="Carregando tarefas">
                <Skeleton className="h-10 rounded-xl" />
                <Skeleton className="h-48 rounded-xl" />
              </div>
            ) : (
              <>
                {/* Situações: contam e filtram. */}
                <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Situação">
                  <ChipButton active={filter === "all"} onClick={() => setFilter("all")} label="Todas" />
                  {chips
                    .filter((c) => !c.hideWhenZero || counts[c.key as MySection] > 0)
                    .map((c) => (
                      <ChipButton
                        key={c.key}
                        active={filter === c.key}
                        onClick={() => setFilter(filter === c.key ? "all" : c.key)}
                        icon={c.icon}
                        tone={c.tone}
                        label={c.label}
                        count={counts[c.key as MySection]}
                      />
                    ))}
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative min-w-0 sm:w-[300px]">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar tarefa, código ou projeto"
                      className="pl-8 pr-8"
                      aria-label="Buscar"
                    />
                    {search && (
                      <button
                        type="button"
                        onClick={() => setSearch("")}
                        aria-label="Limpar busca"
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <Select value={projectId} onValueChange={setProjectId}>
                    <SelectTrigger className="sm:w-[220px]" aria-label="Projeto">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos os projetos</SelectItem>
                      {projectOptions.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {hasFilters && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="self-start sm:self-auto"
                      onClick={() => {
                        setSearch("");
                        setProjectId("all");
                      }}
                    >
                      Limpar filtros
                    </Button>
                  )}
                </div>

                {nothing ? (
                  <Card className="flex flex-col items-center gap-2 p-10 text-center">
                    <CheckCircle2 className="h-8 w-8 text-success" />
                    <p className="font-medium">{hasFilters || filter !== "all" ? "Nada com esse filtro" : "Tudo em dia"}</p>
                    <p className="max-w-md text-sm text-muted-foreground">
                      {hasFilters || filter !== "all"
                        ? "Troque a situação, a busca ou o projeto para ver outras tarefas."
                        : "Quando alguém passar uma tarefa para você, ela aparece aqui."}
                    </p>
                  </Card>
                ) : (
                  <div className="space-y-4">
                    {show("top") && (
                      <TaskSection
                        title="Urgentes"
                        icon={ChevronsUp}
                        tone="text-destructive"
                        tasks={groups.top}
                        lookup={lookup!}
                        onOpen={open}
                        hint="Faça estas primeiro."
                        className="border-destructive/40"
                        showStatus
                      />
                    )}
                    {show("overdue") && (
                      <TaskSection
                        title="Atrasadas"
                        icon={AlertTriangle}
                        tone="text-destructive"
                        tasks={groups.overdue}
                        lookup={lookup!}
                        onOpen={open}
                        showStatus
                      />
                    )}
                    {show("blocked") && (
                      <TaskSection title="Impedidas" icon={Ban} tone="text-destructive" tasks={groups.blocked} lookup={lookup!} onOpen={open} />
                    )}
                    {show("doing") && (
                      <TaskSection
                        title="Em andamento"
                        icon={PlayCircle}
                        tone="text-info"
                        tasks={groups.doing}
                        lookup={lookup!}
                        onOpen={open}
                        showStatus
                      />
                    )}
                    {show("todo") && (
                      <TaskSection title="A fazer" icon={ListTodo} tone="text-primary" tasks={groups.todo} lookup={lookup!} onOpen={open} />
                    )}
                    {show("inbox") && (
                      <InboxSection
                        items={inbox}
                        origin={(i) => inboxOrigin(i, nameOf)}
                        onOpen={(i) => navigate(`/backlog-sem-projeto?item=${i.id}`)}
                        onMove={(i) => navigate(`/backlog-sem-projeto?item=${i.id}&mandar=1`)}
                      />
                    )}
                    {show("planned") && <PlannedSection drafts={planned} />}
                    {show("done") && (
                      <TaskSection
                        title="Concluídas nos últimos 7 dias"
                        icon={CheckCircle2}
                        tone="text-success"
                        tasks={groups.done}
                        lookup={lookup!}
                        onOpen={open}
                        collapsible={filter !== "done"}
                        done
                      />
                    )}
                  </div>
                )}
              </>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}

function ChipButton({
  active,
  onClick,
  label,
  icon: Icon,
  tone,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon?: LucideIcon;
  tone?: string;
  count?: number;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
        active
          ? "border-primary/40 bg-primary/10 text-primary"
          : "border-border bg-card text-muted-foreground hover:text-foreground",
      )}
    >
      {Icon && <Icon className={cn("h-4 w-4", !active && tone)} />}
      {label}
      {count !== undefined && <span className="tabular-nums text-foreground/80">{count}</span>}
    </button>
  );
}

/** Cartão de uma seção: cabeçalho (com setinha quando recolhível) + linhas de 10 em 10. */
function SectionCard<T>({
  title,
  icon: Icon,
  tone,
  items,
  hint,
  collapsible,
  className,
  render,
}: {
  title: string;
  icon: LucideIcon;
  tone: string;
  items: T[];
  hint?: string;
  collapsible?: boolean;
  className?: string;
  render: (item: T) => ReactNode;
}) {
  const [page, setPage] = useState(0);
  const [openState, setOpen] = useState(false);
  const isOpen = !collapsible || openState;
  const p = paginate(items, page, PAGE_SIZE);

  const header = (
    <>
      {collapsible && (
        <ChevronRight className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-90")} />
      )}
      <Icon className={cn("h-4 w-4 shrink-0", tone)} />
      <span className="font-semibold">{title}</span>
      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">{items.length}</span>
      {hint && <span className="hidden min-w-0 truncate text-xs text-muted-foreground md:inline">{hint}</span>}
    </>
  );

  return (
    <Card className={cn("overflow-hidden", className)}>
      {collapsible ? (
        <button
          type="button"
          onClick={() => setOpen(!openState)}
          aria-expanded={isOpen}
          className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
        >
          {header}
          <span className="ml-auto text-xs text-muted-foreground">{isOpen ? "Esconder" : "Mostrar"}</span>
        </button>
      ) : (
        <div className="flex items-center gap-2 px-4 py-3 text-sm">{header}</div>
      )}
      {hint && isOpen && <p className="-mt-1 px-4 pb-2 text-xs text-muted-foreground md:hidden">{hint}</p>}
      {isOpen && (
        <>
          <ul className="divide-y border-t">{p.items.map(render)}</ul>
          {p.pages > 1 && (
            <div className="flex items-center justify-end gap-2 border-t bg-muted/20 px-4 py-2 text-xs text-muted-foreground">
              <span className="mr-auto tabular-nums">
                {p.from}–{p.to} de {p.total}
              </span>
              <Button variant="ghost" size="sm" className="h-7 px-2" disabled={p.page === 0} onClick={() => setPage(p.page - 1)}>
                <ChevronLeft className="mr-1 h-4 w-4" /> Anterior
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2"
                disabled={p.page >= p.pages - 1}
                onClick={() => setPage(p.page + 1)}
              >
                Próxima <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

function TaskSection({
  title,
  icon,
  tone,
  tasks,
  lookup,
  onOpen,
  showStatus,
  collapsible,
  done,
  hint,
  className,
}: {
  title: string;
  hint?: string;
  className?: string;
  icon: LucideIcon;
  tone: string;
  tasks: MyTask[];
  lookup: Lookup;
  onOpen: (t: MyTask) => void;
  /** Mostra o status na linha (seções com mais de um status). */
  showStatus?: boolean;
  collapsible?: boolean;
  done?: boolean;
}) {
  const clocks = useClockById();
  return (
    <SectionCard
      title={title}
      icon={icon}
      tone={tone}
      items={tasks}
      hint={hint}
      className={className}
      collapsible={collapsible}
      render={(t) => {
        const project = t.project_id ? lookup.projects.get(t.project_id) : undefined;
        const key = myTaskKey(t, lookup.projects);
        const stale = done ? null : staleDays(t.status, t.status_changed_at);
        const sprint = t.sprint_id ? lookup.sprints.get(t.sprint_id) : null;
        const impediment = t.status === "blocked" ? lookup.impediments.get(t.id) : undefined;
        const finished = t.completed_at ?? t.updated_at;
        const details = [
          project?.name ?? "Sem projeto",
          done ? null : sprint ?? "Backlog do projeto",
          !done && t.due_date ? `prazo ${format(parseISO(t.due_date), "dd/MM", { locale: ptBR })}` : null,
          done ? `concluída ${format(parseISO(finished), "EEE dd/MM", { locale: ptBR })}` : null,
          done && t.actual_minutes ? formatMinutes(t.actual_minutes) : null,
        ].filter(Boolean);
        return (
          <li key={t.id} className="flex items-center">
            <button
              type="button"
              onClick={() => onOpen(t)}
              className="flex w-full min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
            >
              <div className="min-w-0 flex-1">
                <p className="flex min-w-0 items-center gap-2">
                  {done && <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />}
                  {key && <span className="shrink-0 font-mono text-xs text-muted-foreground">{key}</span>}
                  <span className={cn("truncate text-sm font-medium", done && "text-muted-foreground")}>{t.title}</span>
                  {t.status === "testing" && <TopBadge task={t} />}
                  <BugBadge kind={t.kind} compact />
                </p>
                <p className={cn("mt-0.5 flex min-w-0 items-center gap-2 text-xs text-muted-foreground", t.manager_ask && "flex-wrap gap-y-1")}>
                  <PlanBadge task={t} className={planOf(t) === "unplanned" ? "py-0" : undefined} />
                  <span className="truncate">{details.join(" · ")}</span>
                </p>
                {impediment && (
                  <p className="mt-0.5 truncate text-xs text-destructive" title={impediment.justification}>
                    {blockedForLabel(impediment.created_at)} · {impedimentCategoryLabel(impediment.category)}: {impediment.justification}
                  </p>
                )}
              </div>
              {stale && (
                <span
                  className="hidden shrink-0 items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground sm:inline-flex"
                  title={`Sem trocar de status há ${stale} dias`}
                >
                  <Hourglass className="h-3 w-3" /> {stale}d
                </span>
              )}
              {t.status === "testing" && <PartialDoneBadge variant="compact" />}
              {showStatus && (
                <span className={cn("hidden shrink-0 rounded-full px-2 py-0.5 text-xs sm:inline", statusBadgeColors[t.status])}>
                  {statusLabels[t.status] ?? t.status}
                </span>
              )}
              {!done && showsPriority(t.priority) && (
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs", priorityColors[t.priority])}>
                  {priorityLabels[t.priority] ?? t.priority}
                </span>
              )}
            </button>
            {/* undefined = banco ainda sem o relógio. */}
            {t.status === "in_progress" && t.clock_started_at !== undefined && (
              <div className="flex shrink-0 items-center gap-2 pr-4">
                {clocks.has(t.id) && (
                  <ClockBadge running={!!t.clock_started_at} minutes={clocks.get(t.id)!.minutes} />
                )}
                <ClockToggle taskId={t.id} title={t.title} running={!!t.clock_started_at} />
              </div>
            )}
          </li>
        );
      }}
    />
  );
}

function InboxSection({
  items,
  origin,
  onOpen,
  onMove,
}: {
  items: InboxItem[];
  origin: (i: InboxItem) => string;
  onOpen: (i: InboxItem) => void;
  onMove: (i: InboxItem) => void;
}) {
  return (
    <SectionCard
      title="Sem projeto"
      icon={Inbox}
      tone="text-warning"
      items={items}
      hint="Estão com você no Backlog sem projeto. Escolha o projeto de cada uma."
      render={(i) => (
        <li key={i.id} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/40">
          <button type="button" onClick={() => onOpen(i)} className="min-w-0 flex-1 text-left focus-visible:outline-none">
            <p className="truncate text-sm font-medium">{i.title}</p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {[origin(i), i.estimated_minutes ? `~${formatMinutes(i.estimated_minutes)}` : null].filter(Boolean).join(" · ")}
            </p>
          </button>
          {showsPriority(i.priority) && (
            <span className={cn("hidden shrink-0 rounded-full px-2 py-0.5 text-xs sm:inline", priorityColors[i.priority])}>
              {priorityLabels[i.priority]}
            </span>
          )}
          <Button variant="outline" size="sm" className="shrink-0" onClick={() => onMove(i)}>
            Escolher projeto
          </Button>
        </li>
      )}
    />
  );
}

function PlannedSection({ drafts }: { drafts: PlannedDraft[] }) {
  const week = drafts[0] ? planningLabel(drafts[0].week_start, drafts[0].week_end) : "";
  return (
    <SectionCard
      title={`Previstas no planning ${week}`}
      icon={CalendarClock}
      tone="text-info"
      items={drafts}
      hint="O planning ainda está sendo montado. Viram tarefas quando o Admin finalizar."
      render={(d) => (
        <li key={d.id} className="flex items-center gap-3 px-4 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm font-medium">{d.title}</span>
              {d.kind === "new" && (
                <span className="shrink-0 rounded-full border border-info/30 bg-info/10 px-2 py-0.5 text-xs text-info">nova</span>
              )}
            </p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {[d.project_name ?? "Projeto a definir", d.estimated_minutes ? `~${formatMinutes(d.estimated_minutes)}` : null]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {showsPriority(d.priority) && (
            <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs", priorityColors[d.priority])}>
              {priorityLabels[d.priority]}
            </span>
          )}
        </li>
      )}
    />
  );
}
