import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArrowUpRight, FilterX, History } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { SectionNav } from "@/components/SectionNav";
import { reportSections } from "@/lib/sections";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PeriodFilter } from "@/components/DatePicker";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TaskEventText } from "@/components/TaskEventText";
import { profileLabel, useProfiles } from "@/hooks/useProfiles";
import { notifyError } from "@/lib/errors";
import { taskKey } from "@/lib/task-key";
import { taskLink } from "@/lib/notifications";
import { EVENTS_PAGE_SIZE, EVENT_TYPES, fetchTaskEvents, type EventFilters, type TaskEvent } from "@/lib/task-events";
import { cn } from "@/lib/utils";
import { fetchProjectSprints } from "@/lib/team-sprints";

const ALL = "__all__";

function dayLabel(d: Date) {
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  const same = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (same(d, today)) return "Hoje";
  if (same(d, yest)) return "Ontem";
  return d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
}

/**
 * Movimentações: tudo o que aconteceu com as tarefas (quem, quando, o quê, de → para e a
 * justificativa). Cada pessoa vê os projetos de que participa; o Admin vê tudo.
 */
export default function Movements() {
  const navigate = useNavigate();
  const [projectId, setProjectId] = useState(ALL);
  const [sprintId, setSprintId] = useState(ALL);
  const [userId, setUserId] = useState(ALL);
  const [type, setType] = useState(ALL);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const filters: EventFilters = {
    projectId: projectId === ALL ? undefined : projectId,
    sprintId: sprintId === ALL ? undefined : sprintId,
    userId: userId === ALL ? undefined : userId,
    type: type === ALL ? undefined : type,
    from: from || undefined,
    to: to || undefined,
  };
  const hasFilters = Object.values(filters).some(Boolean);

  const { data: projects = [] } = useQuery({
    queryKey: ["movements-projects"],
    queryFn: async () => {
      const { data, error } = await supabase.from("projects").select("*").order("name");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string; task_prefix?: string | null }[];
    },
  });
  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const { data: sprints = [] } = useQuery({
    queryKey: ["movements-sprints", projectId],
    queryFn: () => fetchProjectSprints(projectId),
    enabled: projectId !== ALL,
  });

  const { data: profiles = [] } = useProfiles();
  const nameOf = (id: string | null) => {
    if (!id) return null;
    const p = profiles.find((x) => x.id === id);
    return p ? profileLabel(p).split("@")[0] : null;
  };

  const eventsQuery = useInfiniteQuery({
    queryKey: ["task-events", "list", filters],
    queryFn: ({ pageParam }) => fetchTaskEvents(filters, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.length === EVENTS_PAGE_SIZE ? last[last.length - 1].created_at : undefined),
  });
  const events = useMemo(() => eventsQuery.data?.pages.flat() ?? [], [eventsQuery.data]);

  const groups = useMemo(() => {
    const out: { day: string; rows: TaskEvent[] }[] = [];
    for (const e of events) {
      const day = dayLabel(new Date(e.created_at));
      const last = out[out.length - 1];
      if (last?.day === day) last.rows.push(e);
      else out.push({ day, rows: [e] });
    }
    return out;
  }, [events]);

  const openTask = async (e: TaskEvent) => {
    try {
      const link = await taskLink(e.roadmap_item_id);
      if (link) navigate(link);
      else notifyError(new Error("Essa tarefa não existe mais."));
    } catch (err) {
      notifyError(err, "Não foi possível abrir a tarefa.");
    }
  };

  const clear = () => {
    setProjectId(ALL);
    setSprintId(ALL);
    setUserId(ALL);
    setType(ALL);
    setFrom("");
    setTo("");
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="space-y-4">
          <PageHeader
            title="Relatórios"
            description="Movimentações: tudo o que aconteceu com as tarefas — quem mudou, o quê, quando e por quê."
          />
          <SectionNav items={reportSections} label="Relatórios" />
        </div>

        <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-7">
          <div className="space-y-1.5 lg:col-span-2">
            <Label>Projeto</Label>
            <Select
              value={projectId}
              onValueChange={(v) => {
                setProjectId(v);
                setSprintId(ALL);
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todos os projetos</SelectItem>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Sprint</Label>
            <Select value={sprintId} onValueChange={setSprintId} disabled={projectId === ALL}>
              <SelectTrigger>
                <SelectValue placeholder="Escolha o projeto" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas</SelectItem>
                {sprints.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Pessoa</Label>
            <Select value={userId} onValueChange={setUserId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas</SelectItem>
                {profiles.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {profileLabel(p)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Tipo</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todos</SelectItem>
                {EVENT_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2 lg:col-span-2">
            <Label htmlFor="mov-period">Período</Label>
            <PeriodFilter
              id="mov-period"
              from={from}
              to={to}
              onChange={(r) => {
                setFrom(r.from);
                setTo(r.to);
              }}
            />
          </div>
          {hasFilters && (
            <div className="sm:col-span-2 lg:col-span-7">
              <Button variant="ghost" size="sm" onClick={clear}>
                <FilterX className="mr-2 h-4 w-4" /> Limpar filtros
              </Button>
            </div>
          )}
        </Card>

        {eventsQuery.isError ? (
          <Card className="p-6 text-center text-sm text-destructive">
            Não foi possível carregar as movimentações. Se for a primeira vez, confira se a migration{" "}
            <code>20261207000000_movimentacoes.sql</code> foi aplicada.
          </Card>
        ) : eventsQuery.isPending ? (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-16 rounded-xl" />
            <Skeleton className="h-16 rounded-xl" />
            <Skeleton className="h-16 rounded-xl" />
          </div>
        ) : events.length === 0 ? (
          <Card className="flex flex-col items-center gap-2 p-10 text-center text-sm text-muted-foreground">
            <History className="h-6 w-6" />
            Nenhuma movimentação {hasFilters ? "com esses filtros" : "ainda"}.
          </Card>
        ) : (
          <div className="space-y-6">
            {groups.map((g) => (
              <section key={g.day} className="space-y-2">
                <h2 className="text-sm font-semibold capitalize text-muted-foreground">{g.day}</h2>
                <Card className="divide-y overflow-hidden">
                  {g.rows.map((e) => {
                    const project = e.project_id ? projectById.get(e.project_id) : undefined;
                    const key = taskKey(project?.task_prefix, e.task_number);
                    const who = nameOf(e.user_id) ?? (e.source === "sistema" ? "Sistema / IA" : "Alguém");
                    const deleted = e.event_type === "deleted";
                    return (
                      <div key={e.id} className="flex gap-3 px-4 py-3">
                        <span className="w-12 shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">
                          {new Date(e.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <button
                            type="button"
                            disabled={deleted}
                            onClick={() => openTask(e)}
                            className={cn(
                              "group flex max-w-full items-center gap-1.5 text-left text-xs text-muted-foreground",
                              !deleted && "hover:text-primary"
                            )}
                            title={deleted ? "Tarefa excluída" : "Abrir a tarefa"}
                          >
                            {key && <span className="shrink-0 font-mono">{key}</span>}
                            <span className={cn("truncate font-medium text-foreground", deleted && "line-through", !deleted && "group-hover:text-primary")}>
                              {e.task_title ?? "Tarefa"}
                            </span>
                            {project && <span className="hidden shrink-0 sm:inline">· {project.name}</span>}
                            {!deleted && <ArrowUpRight className="h-3 w-3 shrink-0 opacity-0 group-hover:opacity-100" />}
                          </button>
                          <TaskEventText event={e} who={who} />
                        </div>
                      </div>
                    );
                  })}
                </Card>
              </section>
            ))}
            {eventsQuery.hasNextPage && (
              <div className="text-center">
                <Button variant="outline" disabled={eventsQuery.isFetchingNextPage} onClick={() => eventsQuery.fetchNextPage()}>
                  {eventsQuery.isFetchingNextPage ? "Carregando..." : "Carregar mais"}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
