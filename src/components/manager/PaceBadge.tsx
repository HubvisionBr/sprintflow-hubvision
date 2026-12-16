import { Gauge, TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { plannedProgress, sprintPace, type ManagerSprint, type Pace } from "@/lib/manager";

const TONE: Record<Pace["tone"], { icon: typeof Gauge; style: string }> = {
  ahead: { icon: TrendingUp, style: "bg-success/15 text-success" },
  ok: { icon: Gauge, style: "bg-info/10 text-info" },
  behind: { icon: TrendingDown, style: "bg-warning/15 text-warning" },
  none: { icon: Gauge, style: "bg-secondary text-muted-foreground" },
};

/** "No ritmo", "Atrasada"...: o que foi feito comparado com os dias que passaram. */
export function PaceBadge({ sprint, today }: { sprint: ManagerSprint; today: string }) {
  const pace = sprintPace(sprint, plannedProgress(sprint.items), today);
  const { icon: Icon, style } = TONE[pace.tone];
  return (
    <span
      title={pace.detail || undefined}
      className={cn("ml-1.5 inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold", style)}
    >
      <Icon className="h-4 w-4" aria-hidden /> {pace.label}
    </span>
  );
}
