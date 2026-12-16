import { Check, ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { PLANNING_STATUS_LABEL, planningLabel } from "@/lib/planning";
import { sprintName, type ManagerSprintOption } from "@/lib/manager";

/** O título da tela é a sprint aberta; clicar mostra as outras, da mais nova para a mais antiga. */
export function SprintSwitcher({
  sprints,
  selected,
  onSelect,
}: {
  sprints: ManagerSprintOption[];
  selected: ManagerSprintOption;
  onSelect: (id: string) => void;
}) {
  if (sprints.length < 2) return <>{sprintName(selected)}</>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${sprintName(selected)}. Trocar de sprint`}
        className="group flex max-w-full items-center gap-1.5 rounded-md pr-1 transition-colors hover:text-primary focus-visible:text-primary focus-visible:underline focus-visible:underline-offset-4 focus-visible:outline-none"
      >
        <span className="truncate">{sprintName(selected)}</span>
        <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        {sprints.map((s) => {
          const on = s.id === selected.id;
          return (
            <DropdownMenuItem key={s.id} onSelect={() => onSelect(s.id)} className="gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate font-medium", on && "text-primary")}>{sprintName(s)}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {s.number ? `${planningLabel(s.week_start, s.week_end)} · ` : ""}
                  {(PLANNING_STATUS_LABEL[s.status] ?? s.status).toLowerCase()}
                </span>
              </span>
              <span className="text-sm tabular-nums text-muted-foreground">{s.total ? Math.round((s.done / s.total) * 100) : 0}%</span>
              <Check className={cn("h-4 w-4 shrink-0 text-primary", !on && "invisible")} aria-hidden />
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
