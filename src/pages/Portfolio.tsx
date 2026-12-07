import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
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
  CheckCircle2,
  Clock,
  FolderKanban,
  Info,
  ListChecks,
  ListFilter,
  Timer,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { WorkTimeUnitToggle } from "@/components/WorkTimeUnitToggle";
import { useWorkTimeUnit } from "@/hooks/useWorkTimeUnit";
import { formatWorkTime, workedMinutes } from "@/lib/work-time";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { SectionNav } from "@/components/SectionNav";
import { reportSections } from "@/lib/sections";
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
  // Arredonda "agora" para o fim da hora corrente. Com o instante exato, a chave do
  // cache mudava a cada visita e a tela nunca reaproveitava o que já tinha carregado.
  const now = new Date();
  now.setMinutes(59, 59, 999);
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
    return <span className="text-xs text-muted-foreground">estável vs. período anterior</span>;
  }
  const up = diff > 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs font-medium",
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
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  delta?: React.ReactNode;
  highlight?: string;
  badge?: string;
  info?: string;
}) {
  return (
    <Card className={cn("min-w-0 p-4", highlight && "border-2", highlight)}>
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground flex items-center gap-1.5 min-w-0">
          <Icon className="h-3.5 w-3.5 shrink-0" />
          <span>{label}</span>
          {info && (
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="Como este indicador é calculado"
                  className="-m-1.5 shrink-0 rounded p-1.5 text-muted-foreground hover:text-foreground transition-colors no-print"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80 text-sm leading-relaxed">
                {info}
              </PopoverContent>
            </Popover>
          )}
        </div>
        <div className="mt-1 font-display text-2xl font-semibold tabular-nums">{value}</div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {delta}
          {badge && (
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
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
  const [unit, setUnit] = useWorkTimeUnit();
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
    placeholderData: keepPreviousData,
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

  // Os indicadores dependem da lista de projetos. Esperar por ela evita uma primeira
  // chamada com a lista vazia, que era jogada fora e refeita logo em seguida.
  const { data: kpis, isPending: kpisPending, isError: kpisError } = useQuery({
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
    enabled: !loadingRows,
    placeholderData: keepPreviousData,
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
    enabled: period !== "all" && !loadingRows,
    placeholderData: keepPreviousData,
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
  const { data: doneItems = [], isPending: itemsPending } = useQuery({
    queryKey: ["portfolio-done-items", visibleProjectIds.join(","), range.from],
    queryFn: async () => {
      if (!visibleProjectIds.length) return [];
      let query = supabase
        .from("roadmap_items")
        .select(
          "id, title, priority, task_type, updated_at, created_at, sprint_id, assignee_id, estimated_hours, actual_hours, actual_minutes, difficulty_level, project_id, description, status"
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
    placeholderData: keepPreviousData,
  });

  const { data: sprints = [] } = useQuery({
    queryKey: ["portfolio-sprints", visibleProjectIds.join(",")],
    queryFn: async () => {
      if (!visibleProjectIds.length) return [];
      const { data, error } = await supabase
        .from("sprint_projects")
        .select("sprints(id, title)")
        .in("project_id", visibleProjectIds);
      if (error) throw error;
      const unique = new Map<string, { id: string; title: string }>();
      for (const r of (data ?? []) as unknown as { sprints: { id: string; title: string } | null }[]) {
        if (r.sprints) unique.set(r.sprints.id, r.sprints);
      }
      return [...unique.values()];
    },
    enabled: visibleProjectIds.length > 0,
    placeholderData: keepPreviousData,
  });

  // Primeira carga: a tela inteira aparece de uma vez, quando tudo chegou, em vez de
  // cada bloco surgir no seu tempo. Depois disso, trocar filtro mantém o conteúdo
  // anterior visível até o novo chegar (sem voltar para os blocos de espera).
  const loadingKpis = loadingRows || kpisPending;
  const loadingItems = loadingRows || (visibleProjectIds.length > 0 && itemsPending);
  const firstLoad = loadingRows || loadingKpis || loadingItems;

  // Minutos apontados por projeto, somados a partir das tarefas concluídas já carregadas.
  const minutesByProject = useMemo(() => {
    const totals = new Map<string, number>();
    for (const item of doneItems) {
      const mins = workedMinutes(item);
      if (mins == null || !item.project_id) continue;
      totals.set(item.project_id, (totals.get(item.project_id) ?? 0) + mins);
    }
    return filteredRows.map((r) => ({
      project_id: r.project_id,
      name: r.name,
      minutes: totals.get(r.project_id) ?? 0,
    }));
  }, [doneItems, filteredRows]);

  const standardProjectIdSet = useMemo(() => new Set(standardProjectIds), [standardProjectIds]);
  const standardMinutesByProject = useMemo(
    () => minutesByProject.filter((p) => standardProjectIdSet.has(p.project_id)),
    [minutesByProject, standardProjectIdSet]
  );
  const logMinutesByProject = useMemo(
    () => minutesByProject.filter((p) => !standardProjectIdSet.has(p.project_id)),
    [minutesByProject, standardProjectIdSet]
  );

  const totalMinutes = useMemo(
    () => standardMinutesByProject.reduce((sum, p) => sum + p.minutes, 0),
    [standardMinutesByProject]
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
    <AppLayout>
      <div className="space-y-6">
        <div className="space-y-4">
        <PageHeader
          title="Relatórios"
          description="Visão geral: desempenho consolidado de todos os projetos."
          actions={
            <>
          <div className="no-print flex flex-wrap items-center gap-2">
            <WorkTimeUnitToggle value={unit} onChange={setUnit} />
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
            </>
          }
        />
        <SectionNav items={reportSections} label="Relatórios" />
        </div>

        {rowsError || kpisError ? (
          <Card className="p-6 text-center text-sm text-destructive">
            Não foi possível carregar os dados da visão geral.
          </Card>
        ) : firstLoad ? (
          <div className="space-y-6" aria-busy="true" aria-label="Carregando a visão geral">
            <div className="grid grid-cols-2 xl:grid-cols-5 gap-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-24 rounded-xl" />
              ))}
            </div>
            <Skeleton className="h-56 rounded-xl" />
            <Skeleton className="h-64 rounded-xl" />
          </div>
        ) : (
          <div className="space-y-6 animate-fade-in">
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
                label="Tempo gasto no período"
                value={formatWorkTime(totalMinutes, unit)}
                info="Soma do tempo apontado (em minutos) ao concluir as tarefas, no período e nos projetos filtrados."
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

        <HoursByProjectChart data={standardMinutesByProject} unit={unit} />

          <ProjectsComparisonTable
            rows={standardRows}
            filterSummary={filterSummary}
            onSelect={(id) => navigate(`/roadmap?project=${id}`)}
            minutesByProject={standardMinutesByProject}
            unit={unit}

          />

        {logRows.length > 0 && (
          <Card className="p-4 md:p-6 space-y-4">
            <div>
              <h3 className="font-semibold flex items-center gap-1.5">
                <ListChecks className="h-4 w-4 text-primary" /> Projetos tipo diário
              </h3>
              <p className="text-xs text-muted-foreground">
                Diários de atividades — sem sprints, apenas registro do tempo gasto.
                {filterSummary ? ` · ${filterSummary}` : ""}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {logRows.map((r) => {
                const minutesEntry = logMinutesByProject.find((h) => h.project_id === r.project_id);
                return (
                  <button
                    key={r.project_id}
                    type="button"
                    onClick={() => navigate(`/log?project=${r.project_id}`)}
                    className="text-left rounded-lg border border-border/60 p-3.5 hover:bg-muted/40 hover:border-primary/30 transition-colors"
                  >
                    <p className="text-sm font-medium truncate">{r.name}</p>
                    <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
                      <span>{formatWorkTime(minutesEntry?.minutes ?? 0, unit)} no período</span>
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
            <CompletedTasksArchive
              title="Histórico global de tarefas concluídas"
              items={doneItems}
              sprints={sprints}
              projects={projectOptions}
            />
        </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
