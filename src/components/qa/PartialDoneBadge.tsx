import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export const PARTIAL_DONE_HINT = "Em teste com o QA. Fica 100% quando ele aprovar.";

/** Círculo com metade preenchida (primary) e o resto em primary/25. */
export function HalfRing({ className, size = 14 }: { className?: string; size?: number }) {
  const r = 6;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden className={cn("shrink-0 -rotate-90", className)}>
      <circle cx="8" cy="8" r={r} fill="none" strokeWidth="2.5" className="stroke-primary/25" />
      <circle
        cx="8"
        cy="8"
        r={r}
        fill="none"
        strokeWidth="2.5"
        strokeDasharray={`${c / 2} ${c}`}
        className="stroke-primary"
      />
    </svg>
  );
}

/** Barra fina: metade sólida, metade clara (tarefa em teste vale 50%). */
export function HalfBar({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("flex w-full overflow-hidden", className)}>
      <div className="h-full w-1/2 bg-primary" />
      <div className="h-full w-1/2 bg-primary/25" />
    </div>
  );
}

export function PartialDoneBadge({
  variant = "full",
  className,
}: {
  variant?: "full" | "compact";
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary",
            className
          )}
        >
          <HalfRing size={12} />
          {variant === "full" ? "Parcialmente concluída" : "50%"}
        </span>
      </TooltipTrigger>
      <TooltipContent>{PARTIAL_DONE_HINT}</TooltipContent>
    </Tooltip>
  );
}
