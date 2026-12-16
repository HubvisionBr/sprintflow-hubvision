import { ChevronsUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { isTop, type Urgency } from "@/lib/urgency";

/** "Urgente": fica acima de tudo no quadro, em Minhas tarefas e no Teste. */
export function TopBadge({ task, className }: { task: Pick<Urgency, "status" | "is_top">; className?: string }) {
  if (!isTop(task)) return null;
  return (
    <span
      title="Urgente: faça esta primeiro"
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full bg-destructive py-0.5 pl-1.5 pr-2 text-xs font-semibold leading-4 text-destructive-foreground",
        className
      )}
    >
      <ChevronsUp className="h-3.5 w-3.5" aria-hidden />
      Urgente
    </span>
  );
}
