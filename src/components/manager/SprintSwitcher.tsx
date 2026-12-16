import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { PLANNING_STATUS_LABEL, planningLabel } from "@/lib/planning";
import { sprintName, type ManagerSprintOption } from "@/lib/manager";

/** As sprints do planning, da mais nova para a mais antiga. Clicar troca a tela toda. */
export function SprintSwitcher({
  sprints,
  selectedId,
  onSelect,
}: {
  sprints: ManagerSprintOption[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selectedId]);

  return (
    <div role="group" aria-label="Escolher a sprint" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-3 pt-1.5">
      {sprints.map((s) => {
        const on = s.id === selectedId;
        const percent = s.total ? Math.round((s.done / s.total) * 100) : 0;
        return (
          <button
            key={s.id}
            ref={on ? selected : undefined}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(s.id)}
            className={cn(
              "relative w-60 shrink-0 overflow-hidden rounded-lg border bg-card px-3 pb-3 pt-2 text-left transition-[border-color,box-shadow,transform] duration-200",
              "hover:-translate-y-0.5 hover:shadow-md motion-reduce:transform-none",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              on ? "border-primary shadow-sm" : "hover:border-primary/40"
            )}
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className={cn("truncate text-sm font-semibold", on && "text-primary")}>{sprintName(s)}</span>
              <span className={cn("text-sm font-semibold tabular-nums", !on && "text-muted-foreground")}>{percent}%</span>
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {s.number ? `${planningLabel(s.week_start, s.week_end)} · ` : ""}
              {(PLANNING_STATUS_LABEL[s.status] ?? s.status).toLowerCase()}
            </span>
            <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-secondary">
              <span className="block h-full bg-primary transition-[width] duration-500 motion-safe:animate-reveal" style={{ width: `${percent}%` }} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
