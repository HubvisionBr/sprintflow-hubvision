import { UserCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Selo da atividade testada pela própria pessoa (sem QA). done: já concluída assim. */
export function SelfTestBadge({ done = false, className }: { done?: boolean; className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full border border-info/30 bg-info/10 px-1.5 py-0.5 text-xs font-medium text-info",
            className
          )}
        >
          <UserCheck className="h-3 w-3" />
          Teste próprio
        </span>
      </TooltipTrigger>
      <TooltipContent>
        {done
          ? "Concluída com teste da própria pessoa, sem passar pelo QA."
          : "Quem testa é a própria pessoa. Deu certo, ela conclui; se não conseguir, passa para o QA."}
      </TooltipContent>
    </Tooltip>
  );
}
