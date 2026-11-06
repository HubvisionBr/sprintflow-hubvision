import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TrendingDown, TrendingUp } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { profileLabel, useProfiles } from "@/hooks/useProfiles";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { HoursByProjectChart } from "@/components/portfolio/HoursByProjectChart";
import { ReportSettingsCard } from "@/components/metrics/ReportSettingsCard";
import { ReportRunsTable } from "@/components/metrics/ReportRunsTable";
import { WeeklyProjectsCard, type ReportProject } from "@/components/metrics/WeeklyProjectsCard";
import { N8nSetupCard } from "@/components/metrics/N8nSetupCard";
import { ReportPreviewDialog, type PreviewContent } from "@/components/metrics/ReportPreviewDialog";
import { cn } from "@/lib/utils";
import { notifyError } from "@/lib/errors";
import {
  averageLeadTimeDays,
  dailySeries,
  fetchTeamMetrics,
  metricsByPerson,
} from "@/lib/team-metrics";
import {
  invokeTeamReports,
  reportMeta,
  type ReportPreview,
  type ReportRun,
  type ReportSettings,
  type ReportType,
} from "@/lib/team-reports";

const periods = { "7": "Últimos 7 dias", "30": "Últimos 30 dias", "90": "Últimos 90 dias" } as const;
type PeriodKey = keyof typeof periods;

const hoursFmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/**
 * Um número da faixa de indicadores. Sem ícone nem legenda embaixo: a explicação fica no
 * tooltip (title), para a faixa ler como uma linha só.
 */
function Kpi({
  label,
  value,
  unit,
  title,
  extra,
  tone,
  className,
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  title?: string;
  extra?: React.ReactNode;
  tone?: "danger";
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 bg-card px-4 py-3", className)} title={title}>
      <div className="truncate text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 flex items-baseline gap-2">
        <span className={cn("font-display text-xl font-semibold tabular-nums", tone === "danger" && "text-destructive")}>
          {value}
          {unit && <span className="ml-0.5 text-sm font-medium text-muted-foreground">{unit}</span>}
        </span>
        {extra}
      </div>
    </div>
  );
}

/** Faixa única de indicadores: uma linha no desktop, 1 + 2 + 2 no celular. */
function KpiStrip({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-5">
      {children}
    </div>
  );
}

function Delta({ current, previous }: { current: number; previous: number }) {
  const diff = current - previous;
  if (diff === 0) return <span>igual ao período anterior</span>;
  const up = diff > 0;
  return (
    <span
      className={cn("inline-flex items-center gap-0.5 text-xs font-medium", up ? "text-success" : "text-destructive")}
      title={`${up ? "+" : ""}${diff} em relação ao período anterior (${previous})`}
    >
      {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {up ? "+" : ""}
      {diff}
    </span>
  );
}

export default function Metrics() {
  const { data: isAdmin } = useIsAdmin();
  const [period, setPeriod] = useState<PeriodKey>("30");
  const days = Number(period);

  // Arredonda para o fim da hora: com o instante exato, a chave do cache mudaria a cada visita.
  const now = useMemo(() => {
    const d = new Date();
    d.setMinutes(59, 59, 999);
    return d;
  }, []);

  const { data: profiles = [] } = useProfiles();
  // Nome de cada pessoa na tabela: o apelido, ou o e-mail enquanto não houver apelido.
  const emails = useMemo(() => new Map(profiles.map((p) => [p.id, profileLabel(p, "")])), [profiles]);
  const realEmails = useMemo(() => new Map(profiles.map((p) => [p.id, p.email ?? ""])), [profiles]);

  const metricsQuery = useQuery({
    queryKey: ["team-metrics", days, now.toISOString()],
    queryFn: () => fetchTeamMetrics(days, now),
    placeholderData: keepPreviousData,
  });

  const { data: projects = [] } = useQuery({
    queryKey: ["report-projects"],
    queryFn: async () => {
      // "*" em vez das colunas nomeadas: o gráfico de horas continua funcionando mesmo
      // num banco que ainda não tem in_weekly_report.
      const { data, error } = await supabase.from("projects").select("*").order("name");
      if (error) throw error;
      return (data ?? []).map((p) => ({ ...p, in_weekly_report: !!p.in_weekly_report })) as ReportProject[];
    },
  });

  const { data: settings = [], isPending: settingsPending } = useQuery({
    queryKey: ["report-settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("report_settings").select("*");
      if (error) throw error;
      return (data ?? []) as ReportSettings[];
    },
    enabled: !!isAdmin,
  });

  const { data: runs = [] } = useQuery({
    queryKey: ["report-runs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("report_runs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as ReportRun[];
    },
    enabled: !!isAdmin,
  });

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [preview, setPreview] = useState<PreviewContent | null>(null);

  const openPreview = async (type: ReportType) => {
    setPreview(null);
    setPreviewLoading(true);
    setPreviewOpen(true);
    try {
      const r = await invokeTeamReports<ReportPreview>({ mode: "preview", type });
      setPreview({
        title: `Pré-visualização · ${reportMeta[type].title}`,
        subject: r.subject,
        // O assunto do semanal já traz o período; não repete.
        meta: r.subject.includes(r.period.label) ? undefined : r.period.label,
        text: r.text,
        html: r.html,
        document: r.document ?? null,
        warning: r.warning,
      });
    } catch (e) {
      setPreviewOpen(false);
      notifyError(e, "Não foi possível gerar a pré-visualização.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const openRun = (run: ReportRun) => {
    setPreviewLoading(false);
    setPreview({
      title: reportMeta[run.report_type as ReportType]?.title ?? run.report_type,
      subject: run.subject,
      meta: new Date(run.created_at).toLocaleString("pt-BR"),
      text: run.content_text,
      html: run.content_html,
      warning: run.error,
    });
    setPreviewOpen(true);
  };

  const data = metricsQuery.data;
  const people = useMemo(() => (data ? metricsByPerson(data, emails) : []), [data, emails]);
  const series = useMemo(() => (data ? dailySeries(data.done, days, now) : []), [data, days, now]);
  const totalHours = useMemo(
    () => (data ? data.done.reduce((s, it) => s + Number(it.actual_hours ?? 0), 0) : 0),
    [data]
  );
  const leadTime = useMemo(() => (data ? averageLeadTimeDays(data.done) : null), [data]);
  const hoursByProject = useMemo(() => {
    const totals = new Map<string, number>();
    for (const it of data?.done ?? []) {
      if (!it.project_id || it.actual_hours == null) continue;
      totals.set(it.project_id, (totals.get(it.project_id) ?? 0) + Number(it.actual_hours));
    }
    return projects.map((p) => ({ project_id: p.id, name: p.name, hours: totals.get(p.id) ?? 0 }));
  }, [data, projects]);

  const lastRunByType = useMemo(() => {
    const map = new Map<string, ReportRun>();
    for (const r of runs) if (!map.has(r.report_type)) map.set(r.report_type, r);
    return map;
  }, [runs]);

  const orderedSettings = [...settings].sort((a, b) => (a.report_type === "daily" ? -1 : b.report_type === "daily" ? 1 : 0));

  return (
    <AppLayout>
      <div className="space-y-6">
        <PageHeader
          title="Métricas"
          description={
            isAdmin
              ? "Ritmo da equipe e os relatórios automáticos que saem do SprintFlow."
              : "Ritmo da equipe nos projetos de que você participa."
          }
          actions={
            <Select value={period} onValueChange={(v) => setPeriod(v as PeriodKey)}>
              <SelectTrigger className="h-9 w-[170px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(periods) as PeriodKey[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {periods[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        />

        {metricsQuery.isError ? (
          <Card className="p-6 text-center text-sm text-destructive">Não foi possível carregar as métricas.</Card>
        ) : !data ? (
          <div className="space-y-6" aria-busy="true" aria-label="Carregando métricas">
            <Skeleton className="h-[68px] rounded-xl" />
            <Skeleton className="h-72 rounded-xl" />
          </div>
        ) : (
          <div className={cn("space-y-6 transition-opacity", metricsQuery.isFetching && "opacity-70")}>
            <KpiStrip>
              <Kpi
                className="col-span-2 md:col-span-1"
                label="Concluídas"
                value={data.done.length}
                title="Tarefas que chegaram em “Concluído” no período, comparadas com o período anterior"
                extra={<Delta current={data.done.length} previous={data.previousDoneCount} />}
              />
              <Kpi
                label="Horas apontadas"
                value={hoursFmt.format(totalHours)}
                unit="h"
                title="Soma das horas registradas nas tarefas concluídas no período"
              />
              <Kpi label="Em andamento" value={data.open.length} title="Agora, em Fazendo ou Testando" />
              <Kpi
                label="Atrasadas"
                value={data.overdue.length}
                title="Agora: prazo vencido e ainda não concluídas"
                tone={data.overdue.length ? "danger" : undefined}
              />
              <Kpi
                label="Tempo médio"
                value={leadTime != null ? hoursFmt.format(leadTime) : "—"}
                unit={leadTime != null ? "dias" : undefined}
                title="Média da criação à conclusão, nas tarefas concluídas no período"
              />
            </KpiStrip>

            <Card className="p-4 md:p-6">
              <div className="mb-4">
                <h3 className="font-semibold">Entregas por dia</h3>
                <p className="text-xs text-muted-foreground">
                  Tarefas que chegaram em “Concluído” em cada dia, e as horas apontadas nelas.
                </p>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={series} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11 }}
                      className="fill-muted-foreground"
                      interval="preserveStartEnd"
                      minTickGap={16}
                    />
                    <YAxis yAxisId="done" allowDecimals={false} tick={{ fontSize: 11 }} className="fill-muted-foreground" />
                    <YAxis yAxisId="hours" orientation="right" tick={{ fontSize: 11 }} className="fill-muted-foreground" />
                    <Tooltip
                      cursor={{ fill: "hsl(var(--muted))" }}
                      contentStyle={{
                        background: "hsl(var(--popover))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: "8px",
                        fontSize: "12px",
                      }}
                      formatter={(value: number, name: string) =>
                        name === "hours" ? [`${value}h`, "Horas"] : [value, "Concluídas"]
                      }
                    />
                    <Bar yAxisId="done" dataKey="done" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={28} />
                    <Line
                      yAxisId="hours"
                      dataKey="hours"
                      type="monotone"
                      stroke="hsl(var(--info))"
                      strokeWidth={2}
                      dot={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card className="min-w-0 p-4 md:p-6">
                <div className="mb-4">
                  <h3 className="font-semibold">Por pessoa</h3>
                  <p className="text-xs text-muted-foreground">
                    Concluídas e horas no período; em andamento e atrasadas são de agora.
                  </p>
                </div>
                {people.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma movimentação no período.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Pessoa</TableHead>
                          <TableHead className="text-right">Concluídas</TableHead>
                          <TableHead className="text-right">Horas</TableHead>
                          <TableHead className="text-right">Andamento</TableHead>
                          <TableHead className="text-right">Atrasadas</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {people.map((p) => (
                          <TableRow key={p.id}>
                            <TableCell className="max-w-[200px] truncate text-sm font-medium" title={realEmails.get(p.id)}>
                              {p.name}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">{p.done}</TableCell>
                            <TableCell className="text-right tabular-nums">{hoursFmt.format(p.hours)}h</TableCell>
                            <TableCell className="text-right tabular-nums">{p.open}</TableCell>
                            <TableCell className={cn("text-right tabular-nums", p.overdue > 0 && "font-medium text-destructive")}>
                              {p.overdue}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </Card>
              <HoursByProjectChart data={hoursByProject} />
            </div>
          </div>
        )}

        {isAdmin && (
          <>
            <div className="pt-4">
              <h2 className="font-display text-lg font-semibold tracking-tight">Relatórios automáticos</h2>
              <p className="text-sm text-muted-foreground">
                O SprintFlow confere de hora em hora se algum relatório está na hora de sair e manda para o n8n.
                Horários no fuso de Brasília.
              </p>
            </div>

            {settingsPending ? (
              <div className="grid gap-6 lg:grid-cols-2">
                <Skeleton className="h-96 rounded-xl" />
                <Skeleton className="h-96 rounded-xl" />
              </div>
            ) : orderedSettings.length === 0 ? (
              <Card className="p-6 text-center text-sm text-muted-foreground">
                A configuração dos relatórios ainda não existe no banco. Aplique a migração <code>team_reports</code>.
              </Card>
            ) : (
              <div className="grid gap-6 lg:grid-cols-2">
                {orderedSettings.map((s) => (
                  <ReportSettingsCard
                    key={s.report_type}
                    settings={s}
                    lastRun={lastRunByType.get(s.report_type)}
                    onPreview={openPreview}
                  />
                ))}
              </div>
            )}

            <div className="grid gap-6 lg:grid-cols-2">
              <WeeklyProjectsCard projects={projects} />
              <N8nSetupCard />
            </div>

            <ReportRunsTable runs={runs} onOpen={openRun} />
          </>
        )}
      </div>

      <ReportPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        loading={previewLoading}
        content={preview}
      />
    </AppLayout>
  );
}
