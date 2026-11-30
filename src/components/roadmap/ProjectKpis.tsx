import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Activity, CheckCircle2, ListTodo, Timer, TrendingUp, type LucideIcon } from "lucide-react";
import type { HealthScore } from "@/lib/roadmap-metrics";

type Props = {
  sprintsCount: number;
  completedTasks: number;
  avgDurationDays: number;
  avgCompletionRate: number; // 0..1
  health: HealthScore;
};

const toneMap: Record<HealthScore["tone"], string> = {
  success: "bg-success/15 text-success border-success/30",
  warning: "bg-warning/15 text-warning border-warning/30",
  destructive: "bg-destructive/15 text-destructive border-destructive/30",
  muted: "bg-muted text-muted-foreground border-border",
};


function Kpi({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  hint?: string;
}) {
  return (
    <Card className="min-w-0 p-4">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </div>
      <div className="mt-1 font-display text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </Card>
  );
}

export function ProjectKpis({
  sprintsCount,
  completedTasks,
  avgDurationDays,
  avgCompletionRate,
  health,
}: Props) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
      <Card
        className={cn(
          "min-w-0 p-4",
          toneMap[health.tone]
        )}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs">
            <Activity className="h-3.5 w-3.5 shrink-0" />
            Health Score
          </div>
          <div className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {health.sampleSize === 0 ? "—" : health.score}
            {health.sampleSize > 0 && (
              <span className="text-sm font-normal">/100</span>
            )}
          </div>
          <div className="text-xs font-medium flex items-center gap-1.5 flex-wrap">
            {health.label}
            {health.partial && (
              <span className="rounded-full bg-background/70 px-1.5 py-0.5 text-xs font-medium">
                Dados parciais
              </span>
            )}
          </div>
        </div>
      </Card>

      <Kpi icon={ListTodo} label="Sprints executadas" value={sprintsCount} />
      <Kpi icon={CheckCircle2} label="Tarefas concluídas" value={completedTasks} />
      <Kpi
        icon={Timer}
        label="Duração média"
        value={avgDurationDays ? `${avgDurationDays}d` : "—"}
      />
      <Kpi
        icon={TrendingUp}
        label="Conclusão média"
        value={`${Math.round(avgCompletionRate * 100)}%`}
        hint="das últimas sprints"
      />
    </div>
  );
}
