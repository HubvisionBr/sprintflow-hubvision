import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Inbox, Plus, Clock, CalendarPlus } from "lucide-react";
import { PlanBadge } from "@/components/PlanBadge";
import { TopBadge } from "@/components/TopBadge";
import type { PlanTask } from "@/lib/plan-origin";
import { cn } from "@/lib/utils";
import {
  priorityColors,
  priorityLabels,
  taskTypeColors,
  BugBadge,
} from "@/lib/task-constants";

type Item = PlanTask & {
  is_top?: boolean | null;
  id: string;
  title: string;
  description?: string | null;
  priority: string;
  task_type: string | null;
  kind?: string | null;
  estimated_hours: number | null;
};

type Props = {
  items: Item[];
  onCreate: () => void;
  onOpenTask?: (item: Item) => void;
  /** "Planejar na sprint": leva a tarefa do backlog para uma sprint. */
  onPlan?: (item: Item) => void;
  /** Ação a mais no topo (ex.: Puxar do Backlog sem projeto). */
  extraAction?: React.ReactNode;
};

export function ProjectBacklog({ items, onCreate, onOpenTask, onPlan, extraAction }: Props) {
  return (
    <Card className="p-4 md:p-6 flex flex-col h-full">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">Backlog do projeto</h3>
          <p className="text-xs text-muted-foreground">
            Itens estratégicos aguardando entrada em uma sprint
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {extraAction}
          <Button size="sm" onClick={onCreate}>
            <Plus className="h-4 w-4 mr-1.5" /> Adicionar
          </Button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-10 border-2 border-dashed rounded-lg">
          <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mb-3">
            <Inbox className="h-6 w-6 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium">Backlog vazio</p>
          <p className="text-xs text-muted-foreground mt-1 max-w-xs">
            Nenhuma tarefa aguardando entrada em uma sprint. Adicione épicos ou features
            futuras e use o botão Planejar de cada uma para levá-la a uma sprint.
          </p>
          <Button size="sm" variant="outline" className="mt-4" onClick={onCreate}>
            <Plus className="h-4 w-4 mr-1.5" /> Adicionar ao backlog
          </Button>
        </div>
      ) : (
        <ul className="space-y-2 overflow-y-auto max-h-[50vh]">
          {[...items].sort((a, b) => Number(!!b.is_top) - Number(!!a.is_top)).map((i) => (
            <li key={i.id} className="group relative">
              {onPlan && (
                <Button
                  size="sm"
                  variant="outline"
                  className="absolute right-2 top-2 z-10 h-7 bg-background px-2 text-xs"
                  onClick={() => onPlan(i)}
                  title="Planejar na sprint"
                >
                  <CalendarPlus className="mr-1 h-3.5 w-3.5" /> Planejar
                </Button>
              )}
              <button
                onClick={() => onOpenTask?.(i)}
                className={cn(
                  "w-full text-left rounded-lg border bg-card hover:bg-muted/40 transition-colors p-3",
                  onPlan && "pr-24"
                )}
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium truncate">{i.title}</span>
                  <TopBadge task={{ status: "backlog", is_top: i.is_top }} />
                  <BugBadge kind={i.kind} />
                  <PlanBadge task={i} />
                  {i.task_type && (
                    <span className={cn("text-xs font-bold px-1.5 py-0.5 rounded", taskTypeColors[i.task_type])}>
                      {i.task_type}
                    </span>
                  )}
                  <Badge variant="outline" className={cn("text-xs", priorityColors[i.priority])}>
                    {priorityLabels[i.priority]}
                  </Badge>
                </div>
                {i.description && (
                  <p className="mt-1 text-xs text-muted-foreground line-clamp-2">
                    {i.description}
                  </p>
                )}
                {null}

              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
