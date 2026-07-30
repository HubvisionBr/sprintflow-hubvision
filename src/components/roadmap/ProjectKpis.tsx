import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Activity, CheckCircle2, ListTodo, Timer, TrendingUp } from "lucide-react";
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
  icon: any;
  label: string;
  value: React.ReactNode;
  hint?: string;
}) {
  return (
    <Card className="p-4 flex items-center gap-3 min-w-0">
      <div className="h-10 w-10 shrink-0 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground truncate">{label}</div>
        <div className="text-xl font-semibold tabular-nums truncate">{value}</div>
        {hint && <div className="text-[11px] text-muted-foreground/80 truncate">{hint}</div>}
      </div>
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
          "p-4 flex items-center gap-3 border-2 min-w-0",
          toneMap[health.tone]
        )}
      >
        <div className="h-10 w-10 shrink-0 rounded-lg bg-background/50 flex items-center justify-center">
          <Activity className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="text-xs opacity-80 truncate">Health Score</div>
          <div className="text-xl font-bold tabular-nums">
            {health.sampleSize === 0 ? "—" : health.score}
            {health.sampleSize > 0 && (
              <span className="text-sm font-normal opacity-80">/100</span>
            )}
          </div>
          <div className="text-[11px] font-medium flex items-center gap-1 flex-wrap">
            {health.label}
            {health.partial && (
              <span className="rounded-full bg-background/60 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide">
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
