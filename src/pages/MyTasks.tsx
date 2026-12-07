import { useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format, isBefore, parseISO, startOfDay, subDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import { AlertTriangle, Ban, CheckCircle2, CircleDot, Hourglass, ListTodo, PlayCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MyWeek } from "@/components/MyWeek";
import { cn } from "@/lib/utils";
import { BugBadge, priorityColors, priorityLabels, statusBadgeColors, statusLabels } from "@/lib/task-constants";
import { staleDays, taskKey } from "@/lib/task-key";
import {
  blockedForLabel,
  fetchOpenImpedimentsByItems,
  impedimentCategoryLabel,
  type Impediment,
} from "@/lib/impediments";

type MyTask = {
  id: string;
  title: string;
  status: string;
  priority: string;
  due_date: string | null;
  project_id: string | null;
  sprint_id: string | null;
  updated_at: string;
  task_number?: number | null;
  status_changed_at?: string | null;
  completed_at?: string | null;
  kind?: string | null;
};

type Lookup = {
  projects: Map<string, { name: string; task_prefix?: string | null }>;
  sprints: Map<string, string>;
  /** Impedimento aberto das tarefas impedidas. */
  impediments: Map<string, Impediment>;
};

const priorityRank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };

/**
 * Minhas tarefas: tudo que está com você, de todos os projetos, numa tela só
 * (o "My Work" do Leantime / Basecamp). Ordem: o que está atrasado, o que está em
 * andamento (paradas primeiro), o que falta começar e o que você entregou na semana.
 */
export default function MyTasks() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("aba") === "semana" ? "semana" : "comigo";

  const { data, isPending, isError } = useQuery({
    queryKey: ["my-tasks", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const weekAgo = subDays(new Date(), 7).toISOString();
      // "*": funciona antes e depois da migration da Onda 1 (chave e datas do fluxo).
      const [openRes, doneRes] = await Promise.all([
        supabase.from("roadmap_items").select("*").eq("assignee_id", user!.id).neq("status", "done").limit(500),
        supabase
          .from("roadmap_items")
          .select("*")
          .eq("assignee_id", user!.id)
          .eq("status", "done")
          .gte("updated_at", weekAgo)
          .order("updated_at", { ascending: false })
          .limit(50),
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
        projects: new Map(
          ((projectsRes.data ?? []) as { id: string; name: string; task_prefix?: string | null }[]).map((p) => [p.id, p])
        ),
        sprints: new Map(((sprintsRes.data ?? []) as { id: string; title: string }[]).map((s) => [s.id, s.title])),
      };
      return { tasks, lookup };
    },
  });

  const groups = useMemo(() => {
    const today = startOfDay(new Date());
    const tasks = data?.tasks ?? [];
    const overdue = (t: MyTask) => t.status !== "done" && t.status !== "blocked" && !!t.due_date && isBefore(parseISO(t.due_date), today);
    const byPriority = (a: MyTask, b: MyTask) =>
      (priorityRank[a.priority] ?? 9) - (priorityRank[b.priority] ?? 9) ||
      (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999");
    return {
      overdue: tasks.filter(overdue).sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? "")),
      // Impedidas aparecem à parte, mesmo com prazo vencido: o que falta é destravar.
      blocked: tasks
        .filter((t) => t.status === "blocked")
        .sort((a, b) => (a.status_changed_at ?? "").localeCompare(b.status_changed_at ?? "")),
      doing: tasks
        .filter((t) => (t.status === "in_progress" || t.status === "testing") && !overdue(t))
        .sort(
          (a, b) =>
            (staleDays(b.status, b.status_changed_at) ?? 0) - (staleDays(a.status, a.status_changed_at) ?? 0) ||
            byPriority(a, b)
        ),
      todo: tasks.filter((t) => t.status === "backlog" && !overdue(t)).sort(byPriority),
      done: tasks.filter((t) => t.status === "done"),
    };
  }, [data]);

  const open = (t: MyTask) => {
    if (!t.project_id) return;
    if (t.sprint_id) navigate(`/sprint-board?project=${t.project_id}&sprint=${t.sprint_id}&task=${t.id}`);
    else navigate(`/roadmap?project=${t.project_id}`);
  };

  const total = groups.overdue.length + groups.blocked.length + groups.doing.length + groups.todo.length;

  return (
    <AppLayout>
      <div className="space-y-6">
        <PageHeader
          title="Minhas tarefas"
          description={
            data
              ? total
                ? `${total} tarefa${total > 1 ? "s" : ""} com você em todos os projetos.`
                : "Nada pendente com você. 🎉"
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
          <TabsContent value="comigo" className="mt-4">
            {isError ? (
              <Card className="p-6 text-center text-sm text-destructive">Não foi possível carregar suas tarefas.</Card>
            ) : isPending ? (
              <div className="space-y-4" aria-busy="true" aria-label="Carregando tarefas">
                <Skeleton className="h-32 rounded-xl" />
                <Skeleton className="h-48 rounded-xl" />
              </div>
            ) : (
              <div className="space-y-6">
                <Group
                  title="Atrasadas"
                  icon={AlertTriangle}
                  tone="danger"
                  tasks={groups.overdue}
                  lookup={data!.lookup}
                  onOpen={open}
                  hideWhenEmpty
                />
                <Group
                  title="Impedidas"
                  icon={Ban}
                  tone="danger"
                  tasks={groups.blocked}
                  lookup={data!.lookup}
                  onOpen={open}
                  hideWhenEmpty
                />
                <Group title="Em andamento" icon={PlayCircle} tasks={groups.doing} lookup={data!.lookup} onOpen={open} empty="Nada em andamento agora." />
                <Group title="A fazer" icon={ListTodo} tasks={groups.todo} lookup={data!.lookup} onOpen={open} empty="Nenhuma tarefa esperando você." />
                <Group
                  title="Concluídas nos últimos 7 dias"
                  icon={CheckCircle2}
                  tone="success"
                  tasks={groups.done}
                  lookup={data!.lookup}
                  onOpen={open}
                  hideWhenEmpty
                  muted
                />
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}

function Group({
  title,
  icon: Icon,
  tasks,
  lookup,
  onOpen,
  tone,
  empty,
  hideWhenEmpty,
  muted,
}: {
  title: string;
  icon: typeof CircleDot;
  tasks: MyTask[];
  lookup: Lookup;
  onOpen: (t: MyTask) => void;
  tone?: "danger" | "success";
  empty?: string;
  hideWhenEmpty?: boolean;
  muted?: boolean;
}) {
  if (hideWhenEmpty && !tasks.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Icon
          className={cn(
            "h-4 w-4",
            tone === "danger" ? "text-destructive" : tone === "success" ? "text-success" : "text-primary"
          )}
        />
        {title}
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">{tasks.length}</span>
      </h2>
      {tasks.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        <Card className={cn("divide-y divide-border overflow-hidden", muted && "opacity-80")}>
          {tasks.map((t) => {
            const project = t.project_id ? lookup.projects.get(t.project_id) : undefined;
            const key = taskKey(project?.task_prefix, t.task_number);
            const stale = staleDays(t.status, t.status_changed_at);
            const sprint = t.sprint_id ? lookup.sprints.get(t.sprint_id) : null;
            const impediment = t.status === "blocked" ? lookup.impediments.get(t.id) : undefined;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onOpen(t)}
                className="flex w-full min-w-0 items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex min-w-0 items-center gap-2">
                    {key && <span className="shrink-0 font-mono text-xs text-muted-foreground">{key}</span>}
                    <span className={cn("truncate text-sm font-medium", t.status === "done" && "line-through decoration-muted-foreground/50")}>
                      {t.title}
                    </span>
                    <BugBadge kind={t.kind} compact />
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {project?.name ?? "Sem projeto"}
                    {sprint ? ` · ${sprint}` : " · backlog"}
                    {t.due_date && t.status !== "done" ? ` · prazo ${format(parseISO(t.due_date), "dd/MM", { locale: ptBR })}` : ""}
                  </p>
                  {impediment && (
                    <p className="mt-0.5 truncate text-xs text-destructive" title={impediment.justification}>
                      {blockedForLabel(impediment.created_at)} · {impedimentCategoryLabel(impediment.category)}: {impediment.justification}
                    </p>
                  )}
                </div>
                {stale && (
                  <span
                    className="hidden shrink-0 items-center gap-1 rounded border border-border bg-muted px-1.5 py-0.5 text-xs text-muted-foreground sm:inline-flex"
                    title={`Sem trocar de status há ${stale} dias`}
                  >
                    <Hourglass className="h-3 w-3" /> {stale}d
                  </span>
                )}
                <span className={cn("hidden shrink-0 rounded-full px-2 py-0.5 text-xs sm:inline", statusBadgeColors[t.status])}>
                  {statusLabels[t.status] ?? t.status}
                </span>
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs", priorityColors[t.priority])}>
                  {priorityLabels[t.priority] ?? t.priority}
                </span>
              </button>
            );
          })}
        </Card>
      )}
    </section>
  );
}
