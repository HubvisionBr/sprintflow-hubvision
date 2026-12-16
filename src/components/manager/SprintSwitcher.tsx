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
    <div role="group" aria-label="Escolher a sprint" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-3 pt-1 sm:pb-1">
      {sprints.map((s) => {
        const on = s.id === selectedId;
        return (
          <button
            key={s.id}
            ref={on ? selected : undefined}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(s.id)}
            className={cn(
              "shrink-0 rounded-lg border bg-card px-4 py-2 text-left transition-[border-color,box-shadow] duration-200 hover:shadow-md",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              on ? "border-primary shadow-sm" : "hover:border-primary/40"
            )}
          >
            <span className={cn("block text-sm font-semibold", on && "text-primary")}>{sprintName(s)}</span>
            <span className="block text-xs text-muted-foreground">
              {s.number ? `${planningLabel(s.week_start, s.week_end)} · ` : ""}
              {(PLANNING_STATUS_LABEL[s.status] ?? s.status).toLowerCase()}
            </span>
          </button>
        );
      })}
    </div>
  );
}
