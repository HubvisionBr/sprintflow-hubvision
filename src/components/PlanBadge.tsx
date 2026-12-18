import { CalendarCheck, MessageSquareQuote } from "lucide-react";
import { useProfileMap } from "@/hooks/useProfiles";
import { PLAN_LABEL, planOf, planText, type PlanOrigin, type PlanTask } from "@/lib/plan-origin";
import { cn } from "@/lib/utils";

/**
 * O selo da origem, igual em todas as telas: "Planejada" discreta, "Não planejada" em destaque
 * e com o dia em que nasceu. Ao passar o mouse: hora, quem criou e se o Admin corrigiu.
 * O que o gestor pediu ganha também "Pedido do gestor".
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
  const ask = task.manager_ask ? <ManagerAskBadge waiting={task.manager_ask === "next" && !origin} className={className} /> : null;
  if (!origin) return ask;
  const text = planText(origin, {
    createdAt: task.created_at,
    createdBy: createdBy ?? (task.user_id ? names.get(task.user_id) : null),
    setAt: task.plan_set_at,
    setBy: task.plan_set_by ? names.get(task.plan_set_by) : null,
  });
  const badge = (
    <span
      title={text}
      className={cn(
        // Em espaço estreito encurta com "…"; o texto inteiro fica no title.
        "inline-flex min-w-0 max-w-full items-center gap-1 whitespace-nowrap rounded-full text-xs leading-4",
        origin === "planned" && "text-muted-foreground",
        origin === "unplanned" && "border border-dashed border-primary/50 bg-primary/5 px-2 py-0.5 font-medium text-primary",
        origin === "before" && "border bg-secondary px-2 py-0.5 text-muted-foreground",
        className
      )}
    >
      {origin === "planned" && <CalendarCheck className="h-3 w-3 shrink-0" aria-hidden />}
      <span className="min-w-0 truncate">
        {PLAN_LABEL[origin]}
        {origin === "unplanned" && task.created_at && (
          <span className="font-normal tabular-nums"> · {dayMonth(task.created_at)}</span>
        )}
      </span>
    </span>
  );
  return ask ? (
    <>
      {badge}
      {ask}
    </>
  ) : (
    badge
  );
}

/** `waiting`: ainda não entrou em nenhuma sprint. */
function ManagerAskBadge({ waiting, className }: { waiting: boolean; className?: string }) {
  return (
    <span
      title={waiting ? "O gestor pediu para o próximo planning." : "O gestor criou esta atividade."}
      className={cn(
        "inline-flex min-w-0 max-w-full items-center gap-1 whitespace-nowrap rounded-full border border-info/30 bg-info/10 px-2 py-0.5 text-xs font-medium leading-4 text-info",
        className
      )}
    >
      <MessageSquareQuote className="h-3 w-3 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">{waiting ? "Pedido do gestor · próximo planning" : "Pedido do gestor"}</span>
    </span>
  );
}

const dayMonth = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
