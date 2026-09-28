import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Clock,
  FolderKanban,
  Info,
  LayoutGrid,
  ListChecks,
  ListFilter,
  Timer,
  TrendingDown,
  TrendingUp,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { healthFromScore } from "@/lib/roadmap-metrics";
import {
  ProjectsComparisonTable,
  HEALTH_EXPLANATION,
  type PortfolioProjectRow,

} from "@/components/portfolio/ProjectsComparisonTable";
import { HoursByProjectChart } from "@/components/portfolio/HoursByProjectChart";
import { CompletedTasksArchive } from "@/components/roadmap/CompletedTasksArchive";

type PeriodKey = "30d" | "quarter" | "year" | "all";

const periodLabels: Record<PeriodKey, string> = {
  "30d": "Últimos 30 dias",
  quarter: "Último trimestre",
  year: "Último ano",
  all: "Todo o período",
};

const periodDays: Record<Exclude<PeriodKey, "all">, number> = {
  "30d": 30,
  quarter: 90,
  year: 365,
};

/** Janela atual e janela anterior de mesmo tamanho (para variação). */
function resolveRange(period: PeriodKey) {
  if (period === "all") {
    return { from: null, to: null, prevFrom: null, prevTo: null };
  }
  const days = periodDays[period];
  const now = new Date();
  const from = new Date(now.getTime() - days * 86400_000);
  const prevFrom = new Date(now.getTime() - 2 * days * 86400_000);
  return {
    from: from.toISOString(),
    to: now.toISOString(),
    prevFrom: prevFrom.toISOString(),
    prevTo: from.toISOString(),
  };
}

const statusOptions = [
  { value: "all", label: "Todos os status" },
  { value: "active", label: "Ativos" },
  { value: "completed", label: "Concluídos" },
  { value: "suspended", label: "Suspensos" },
];

type Kpis = {
  projects_completed: number;
  tasks_done: number;
  avg_delivery_days: number | null;
  avg_health: number | null;
};

function Delta({ current, previous, suffix = "" }: { current: number | null; previous: number | null; suffix?: string }) {
  if (current == null || previous == null) return null;
  const diff = Math.round((current - previous) * 10) / 10;
  if (diff === 0) {
    return <span className="text-[11px] text-muted-foreground">estável vs. período anterior</span>;
  }
  const up = diff > 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-[11px] font-medium",
        up ? "text-success" : "text-destructive"
      )}
    >
      {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {up ? "+" : ""}
      {diff}
      {suffix} vs. anterior
    </span>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  delta,
  highlight,
  badge,
  info,
}: {
  icon: any;
  label: string;
  value: React.ReactNode;
  delta?: React.ReactNode;
  highlight?: string;
  badge?: string;
  info?: string;
}) {
  return (
    <Card className={cn("p-4 flex items-center gap-3 min-w-0", highlight && "border-2", highlight)}>
      <div className="h-10 w-10 shrink-0 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground flex items-center gap-1 min-w-0">
          <span className="truncate">{label}</span>
          {info && (
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="Como este indicador é calculado"
                  className="shrink-0 text-muted-foreground/70 hover:text-foreground transition-colors no-print"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80 text-xs leading-relaxed">
                {info}
              </PopoverContent>
            </Popover>
          )}
        </div>
        <div className="text-xl font-semibold tabular-nums truncate">{value}</div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {delta}
          {badge && (
            <span className="rounded-full bg-muted px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
              {badge}
            </span>
          )}
        </div>
      </div>
    </Card>
  );
}

export default function Portfolio() {
  const navigate = useNavigate();
  const [period, setPeriod] = useState<PeriodKey>("quarter");
  const [status, setStatus] = useState<string>("all");
  const [selectedProjects, setSelectedProjects] = useState<string[]>([]);

  const range = useMemo(() => resolveRange(period), [period]);
  const statuses = status === "all" ? null : [status];
  const projectFilter = selectedProjects.length ? selectedProjects : null;

  const { data: rows = [], isLoading: loadingRows, isError: rowsError } = useQuery({
    queryKey: ["portfolio-projects", range.from, range.to],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("portfolio_projects", {
        _from: range.from,
        _to: range.to,
      });
      if (error) throw error;
      return (data ?? []) as PortfolioProjectRow[];
    },
  });

  // KPIs de sprint/health só fazem sentido para projetos "padrão" — projetos tipo
  // diário nunca ficam de fora por engano, mas também nunca entram nessas contas.
  const standardProjectIds = useMemo(
    () => rows.filter((r) => r.project_type !== "log").map((r) => r.project_id),
    [rows]
  );
  const kpiProjectIds = useMemo(
    () => (projectFilter ?? standardProjectIds).filter((id) => standardProjectIds.includes(id)),
    [projectFilter, standardProjectIds]
  );

  const { data: kpis, isLoading: loadingKpis, isError: kpisError } = useQuery({
    queryKey: ["portfolio-kpis", range.from, range.to, status, kpiProjectIds.join(",")],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("portfolio_kpis", {
        _from: range.from,
        _to: range.to,
        _statuses: statuses,
        _project_ids: kpiProjectIds,
      });
      if (error) throw error;
      return ((data ?? [])[0] ?? null) as Kpis | null;
    },
  });

  const { data: prevKpis } = useQuery({
    queryKey: ["portfolio-kpis-prev", range.prevFrom, range.prevTo, status, kpiProjectIds.join(",")],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("portfolio_kpis", {
        _from: range.prevFrom,
        _to: range.prevTo,
        _statuses: statuses,
        _project_ids: kpiProjectIds,
      });
      if (error) throw error;
      return ((data ?? [])[0] ?? null) as Kpis | null;
    },
    enabled: period !== "all",
  });

  const filteredRows = useMemo(
    () =>
      rows
        .filter((r) => (status === "all" ? true : r.status === status))
        .filter((r) => (projectFilter ? projectFilter.includes(r.project_id) : true)),
    [rows, status, projectFilter]
  );

  const standardRows = useMemo(
    () => filteredRows.filter((r) => r.project_type !== "log"),
    [filteredRows]
  );
  const logRows = useMemo(
    () => filteredRows.filter((r) => r.project_type === "log"),
    [filteredRows]
  );

  const visibleProjectIds = filteredRows.map((r) => r.project_id);

  // Histórico global de tarefas concluídas nos projetos visíveis.
  const { data: doneItems = [], isLoading: loadingItems } = useQuery({
    queryKey: ["portfolio-done-items", visibleProjectIds.join(","), range.from],
    queryFn: async () => {
      if (!visibleProjectIds.length) return [];
      let query = supabase
        .from("roadmap_items")
        .select(
          "id, title, priority, task_type, updated_at, created_at, sprint_id, assignee_id, estimated_hours, actual_hours, difficulty_level, project_id, description, status"
        )
        .eq("status", "done")
        .in("project_id", visibleProjectIds)
        .order("updated_at", { ascending: false })
        .limit(500);
      if (range.from) query = query.gte("updated_at", range.from);
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
    enabled: visibleProjectIds.length > 0,
  });

  const { data: sprints = [] } = useQuery({
    queryKey: ["portfolio-sprints", visibleProjectIds.join(",")],
    queryFn: async () => {
      if (!visibleProjectIds.length) return [];
      const { data, error } = await supabase
        .from("sprints")
        .select("id, title")
        .in("project_id", visibleProjectIds);
      if (error) throw error;
      return (data ?? []) as { id: string; title: string }[];
    },
    enabled: visibleProjectIds.length > 0,
  });

  // Horas gastas (actual_hours) por projeto, somadas a partir das tarefas concluídas já carregadas.
  const hoursByProject = useMemo(() => {
    const totals = new Map<string, number>();
    for (const item of doneItems as { project_id: string | null; actual_hours: number | null }[]) {
      if (item.actual_hours == null || !item.project_id) continue;
      totals.set(item.project_id, (totals.get(item.project_id) ?? 0) + Number(item.actual_hours));
    }
    return filteredRows.map((r) => ({
      project_id: r.project_id,
      name: r.name,
      hours: totals.get(r.project_id) ?? 0,
    }));
  }, [doneItems, filteredRows]);

  const standardProjectIdSet = useMemo(() => new Set(standardProjectIds), [standardProjectIds]);
  const standardHoursByProject = useMemo(
    () => hoursByProject.filter((p) => standardProjectIdSet.has(p.project_id)),
    [hoursByProject, standardProjectIdSet]
  );
  const logHoursByProject = useMemo(
    () => hoursByProject.filter((p) => !standardProjectIdSet.has(p.project_id)),
    [hoursByProject, standardProjectIdSet]
  );

  const totalHours = useMemo(
    () => Math.round(standardHoursByProject.reduce((sum, p) => sum + p.hours, 0) * 10) / 10,
    [standardHoursByProject]
  );

  const partialProjects = standardRows.filter(
    (r) => r.health_sprints > 0 && r.health_sprints < 3
  ).length;

  const projectOptions = rows.map((r) => ({ id: r.project_id, name: r.name }));

  /** Resumo textual dos filtros ativos — usado no CSV/impressão. */
  const filterSummary = useMemo(() => {
    const parts = [periodLabels[period]];
    if (status !== "all") {
      parts.push(statusOptions.find((o) => o.value === status)?.label ?? status);
    }
    if (selectedProjects.length) {
      parts.push(`${selectedProjects.length} projeto(s) selecionado(s)`);
    }
    return parts.join(" · ");
  }, [period, status, selectedProjects]);


  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="no-print sticky top-0 z-30 border-b border-border bg-card/80 backdrop-blur">
        <div className="w-full px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight">
              Sprint<span className="text-primary">Flow</span>
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full px-6 lg:px-10 py-10 animate-fade-in space-y-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate("/dashboard")}
              aria-label="Voltar para projetos"
              className="shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
                <LayoutGrid className="h-3.5 w-3.5" /> Visão agregada
              </div>
              <h1 className="font-display text-3xl font-bold tracking-tight">Visão geral</h1>
              <p className="text-muted-foreground mt-1.5 text-sm">
                Desempenho consolidado de todos os projetos do workspace.
              </p>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <Select value={period} onValueChange={(v) => setPeriod(v as PeriodKey)}>
              <SelectTrigger className="h-9 w-[180px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(periodLabels) as PeriodKey[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {periodLabels[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="h-9 w-[170px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statusOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-9 text-xs">
                  <ListFilter className="mr-2 h-3.5 w-3.5" />
                  {selectedProjects.length
                    ? `${selectedProjects.length} projeto${selectedProjects.length > 1 ? "s" : ""}`
                    : "Todos os projetos"}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-72 overflow-y-auto w-64">
                <DropdownMenuLabel>Filtrar projetos</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {projectOptions.length === 0 ? (
                  <div className="px-2 py-3 text-xs text-muted-foreground">Nenhum projeto.</div>
                ) : (
                  projectOptions.map((p) => (
                    <DropdownMenuCheckboxItem
                      key={p.id}
                      checked={selectedProjects.includes(p.id)}
                      onCheckedChange={(checked) =>
                        setSelectedProjects((prev) =>
                          checked ? [...prev, p.id] : prev.filter((id) => id !== p.id)
                        )
                      }
                      onSelect={(e) => e.preventDefault()}
                    >
                      <span className="truncate">{p.name}</span>
                    </DropdownMenuCheckboxItem>
                  ))
                )}
                {selectedProjects.length > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <button
                      className="w-full px-2 py-1.5 text-left text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => setSelectedProjects([])}
                    >
                      Limpar seleção
                    </button>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {loadingKpis ? (
          <div className="grid grid-cols-2 xl:grid-cols-5 gap-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-24 rounded-xl" />
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 xl:grid-cols-5 gap-3">
              <KpiCard
                icon={CheckCircle2}
                label="Projetos concluídos no período"
                value={kpis?.projects_completed ?? 0}
                delta={
                  <Delta
                    current={kpis?.projects_completed ?? null}
                    previous={prevKpis?.projects_completed ?? null}
                  />
                }
              />
              <KpiCard
                icon={FolderKanban}
                label="Tarefas concluídas"
                value={kpis?.tasks_done ?? 0}
                delta={
                  <Delta current={kpis?.tasks_done ?? null} previous={prevKpis?.tasks_done ?? null} />
                }
              />
              <KpiCard
                icon={Timer}
                label="Tempo médio de entrega"
                value={kpis?.avg_delivery_days != null ? `${kpis.avg_delivery_days}d` : "—"}
                delta={
                  <Delta
                    current={kpis?.avg_delivery_days ?? null}
                    previous={prevKpis?.avg_delivery_days ?? null}
                    suffix="d"
                  />
                }
              />
              <KpiCard
                icon={Clock}
                label="Horas gastas no período"
                value={`${totalHours}h`}
                info="Soma de actual_hours (horas apontadas ao concluir a tarefa) de todas as tarefas concluídas no período e projetos filtrados."
              />
              <KpiCard
                icon={Activity}
                label="Health Score médio"
                value={
                  kpis?.avg_health != null ? (
                    <>
                      {Math.round(kpis.avg_health)}
                      <span className="text-sm font-normal text-muted-foreground">/100</span>
                    </>
                  ) : (
                    "—"
                  )
                }
                delta={
                  <Delta current={kpis?.avg_health ?? null} previous={prevKpis?.avg_health ?? null} />
                }
                badge={partialProjects > 0 ? "Dados parciais" : undefined}
                info={HEALTH_EXPLANATION}
              />
            </div>
          </>
        )}

        {!loadingItems && <HoursByProjectChart data={standardHoursByProject} />}

        {rowsError || kpisError ? (
          <Card className="p-6 text-center text-sm text-destructive">
            Não foi possível carregar os dados da visão geral.
          </Card>
        ) : loadingRows ? (
          <Skeleton className="h-64 rounded-xl" />
        ) : (
          <ProjectsComparisonTable
            rows={standardRows}
            filterSummary={filterSummary}
            onSelect={(id) => navigate(`/roadmap?project=${id}`)}
            hoursByProject={standardHoursByProject}

          />
        )}

        {!loadingRows && logRows.length > 0 && (
          <Card className="p-4 md:p-6 space-y-4">
            <div>
              <h3 className="font-semibold flex items-center gap-1.5">
                <ListChecks className="h-4 w-4 text-primary" /> Projetos tipo diário
              </h3>
              <p className="text-xs text-muted-foreground">
                Diários de atividades — sem sprints, apenas registro de horas.
                {filterSummary ? ` · ${filterSummary}` : ""}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {logRows.map((r) => {
                const hoursEntry = logHoursByProject.find((h) => h.project_id === r.project_id);
                return (
                  <button
                    key={r.project_id}
                    type="button"
                    onClick={() => navigate(`/log?project=${r.project_id}`)}
                    className="text-left rounded-lg border border-border/60 p-3.5 hover:bg-muted/40 hover:border-primary/30 transition-colors"
                  >
                    <p className="text-sm font-medium truncate">{r.name}</p>
                    <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
                      <span>{hoursEntry?.hours ?? 0}h no período</span>
                      <span>·</span>
                      <span>{r.tasks_total} {r.tasks_total === 1 ? "registro" : "registros"}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>
        )}

        <div className="no-print">
          {loadingItems ? (
            <Skeleton className="h-[60vh] min-h-[420px] rounded-xl" />
          ) : (
            <CompletedTasksArchive
              title="Histórico global de tarefas concluídas"
              items={doneItems as any}
              sprints={sprints}
              projects={projectOptions}
            />
          )}
        </div>

      </main>
    </div>
  );
}
