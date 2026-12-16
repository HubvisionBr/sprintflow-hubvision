import { CalendarCheck } from "lucide-react";
import { useProfileMap } from "@/hooks/useProfiles";
import { PLAN_LABEL, planOf, planText, type PlanOrigin, type PlanTask } from "@/lib/plan-origin";
import { cn } from "@/lib/utils";

/**
 * O selo da origem, igual em todas as telas: "Planejada" discreta, "Não planejada" em destaque
 * e com o dia em que nasceu. Ao passar o mouse: hora, quem criou e se o Admin corrigiu.
 */
export function PlanBadge({
  task,
  origin = planOf(task),
  createdBy,
  className,
}: {
  task: PlanTask;
  /** Quando a tela sabe mais que a tarefa (Gestor, semana). */
  origin?: PlanOrigin | null;
  /** Nome pronto; sem ele, vem de user_id. */
  createdBy?: string | null;
  className?: string;
}) {
  const names = useProfileMap();
  if (!origin) return null;
  const text = planText(origin, {
    createdAt: task.created_at,
    createdBy: createdBy ?? (task.user_id ? names.get(task.user_id) : null),
    setAt: task.plan_set_at,
    setBy: task.plan_set_by ? names.get(task.plan_set_by) : null,
  });
  return (
    <span
      title={text}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full text-xs leading-4",
        origin === "planned" && "text-muted-foreground",
        origin === "unplanned" && "border border-dashed border-primary/50 bg-primary/5 px-2 py-0.5 font-medium text-primary",
        origin === "before" && "border bg-secondary px-2 py-0.5 text-muted-foreground",
        className
      )}
    >
      {origin === "planned" && <CalendarCheck className="h-3 w-3" aria-hidden />}
      {PLAN_LABEL[origin]}
      {origin === "unplanned" && task.created_at && (
        <span className="font-normal tabular-nums">· {dayMonth(task.created_at)}</span>
      )}
    </span>
  );
}

const dayMonth = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
