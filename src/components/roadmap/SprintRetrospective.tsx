import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { ArrowDown, ArrowRight, ArrowUp, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  averageCompletionRate,
  generateInsight,
  type SprintMetrics,
} from "@/lib/roadmap-metrics";
import {
  taskTypeColors,
  priorityColors,
  priorityLabels,
} from "@/lib/task-constants";

type Props = { metrics: SprintMetrics[] };

function Distribution({
  title,
  data,
  colorMap,
  labelMap,
}: {
  title: string;
  data: Record<string, number>;
  colorMap: Record<string, string>;
  labelMap?: Record<string, string>;
}) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((a, [, n]) => a + n, 0);
  if (total === 0) {
    return (
      <div>
        <div className="text-xs font-medium text-muted-foreground mb-2">{title}</div>
        <div className="text-xs text-muted-foreground/80">Sem dados</div>
      </div>
    );
  }
  return (
    <div>
      <div className="text-xs font-medium text-muted-foreground mb-2">{title}</div>
      <div className="flex h-2 rounded-full overflow-hidden bg-muted">
        {entries.map(([key, n]) => (
          <div
            key={key}
            className={cn("h-full", colorMap[key])}
            style={{ width: `${(n / total) * 100}%` }}
            title={`${labelMap?.[key] ?? key}: ${n}`}
          />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
        {entries.map(([key, n]) => (
          <div key={key} className="inline-flex items-center gap-1.5 text-[11px]">
            <span
              className={cn("inline-block h-2 w-2 rounded-sm", colorMap[key])}
              aria-hidden
            />
            <span className="text-muted-foreground">
              {labelMap?.[key] ?? key} · {n} ({Math.round((n / total) * 100)}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SprintRetrospective({ metrics }: Props) {
  const last = metrics[metrics.length - 1];
  if (!last) {
    return (
      <Card className="p-6 text-center text-sm text-muted-foreground">
        Nenhuma sprint para gerar retrospectiva ainda.
      </Card>
    );
  }
  const prior = metrics.slice(0, -1);
  const historyAvg = averageCompletionRate(prior);
  const deltaPP = Math.round((last.completionRate - historyAvg) * 100);
  const pct = Math.round(last.completionRate * 100);
  const insight = generateInsight(last, historyAvg);

  const trendIcon = deltaPP > 2 ? ArrowUp : deltaPP < -2 ? ArrowDown : ArrowRight;
  const trendTone =
    deltaPP > 2 ? "text-success" : deltaPP < -2 ? "text-destructive" : "text-muted-foreground";
  const TrendIcon = trendIcon;

  return (
    <Card className="p-4 md:p-6 space-y-5 border-primary/30">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            Retrospectiva automática
          </div>
          <h3 className="text-lg font-semibold truncate">{last.sprint.title}</h3>
        </div>
        <Badge variant="outline" className="shrink-0">
          Sprint mais recente
        </Badge>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-2">
          <div className="text-xs text-muted-foreground">Taxa de conclusão</div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold tabular-nums">{pct}%</span>
            <span className="text-sm text-muted-foreground">
              {last.done}/{last.total}
            </span>
          </div>
          <Progress value={pct} className="h-2" />
          {prior.length > 0 && (
            <div className={cn("inline-flex items-center gap-1 text-xs", trendTone)}>
              <TrendIcon className="h-3 w-3" />
              {deltaPP === 0
                ? "Igual à média histórica"
                : `${deltaPP > 0 ? "+" : ""}${deltaPP}pp vs média histórica`}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="text-xs text-muted-foreground">Tempo estimado (concluídas)</div>
          <div className="text-3xl font-bold tabular-nums">
            {last.estimatedHours || 0}
            <span className="text-base font-normal text-muted-foreground">h</span>
          </div>
          <div className="text-xs text-muted-foreground">
            Soma das estimativas nas tarefas entregues
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs text-muted-foreground">Prioridades críticas</div>
          <div className="text-3xl font-bold tabular-nums">
            {last.criticalDone}
            <span className="text-base font-normal text-muted-foreground">/{last.criticalTotal || 0}</span>
          </div>
          <div className="text-xs text-muted-foreground">Resolvidas nesta sprint</div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t">
        <Distribution
          title="Distribuição por tipo (concluídas)"
          data={last.byType}
          colorMap={{
            BE: "bg-blue-500",
            FE: "bg-purple-500",
            DB: "bg-amber-500",
            N8N: "bg-pink-500",
          }}
        />
        <Distribution
          title="Distribuição por prioridade (concluídas)"
          data={last.byPriority}
          labelMap={priorityLabels}
          colorMap={{
            low: "bg-secondary-foreground/40",
            medium: "bg-primary",
            high: "bg-warning",
            critical: "bg-destructive",
          }}
        />
      </div>

      <div className="flex items-start gap-3 rounded-lg border border-primary/20 bg-primary/5 p-4">
        <Sparkles className="h-4 w-4 shrink-0 text-primary mt-0.5" />
        <p className="text-sm leading-relaxed">{insight}</p>
      </div>
    </Card>
  );
}
