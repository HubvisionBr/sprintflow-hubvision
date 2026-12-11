import { Bug } from "lucide-react";
import { cn } from "@/lib/utils";

export const statusLabels: Record<string, string> = {
  backlog: "A fazer",
  in_progress: "Fazendo",
  testing: "Testando",
  blocked: "Impedida",
  done: "Concluído",
};

export const statusOrder = ["backlog", "in_progress", "testing", "done"] as const;

export const statusBadgeColors: Record<string, string> = {
  backlog: "bg-secondary text-secondary-foreground border border-border",
  in_progress: "bg-info/10 text-info border border-info/30",
  testing: "bg-warning/15 text-warning border border-warning/30",
  blocked: "bg-destructive/15 text-destructive border border-destructive/30",
  done: "bg-success/15 text-success border border-success/30",
};

export const priorityLabels: Record<string, string> = {
  low: "Baixa",
  medium: "Média",
  high: "Alta",
  critical: "Crítica",
};

export const priorityColors: Record<string, string> = {
  low: "bg-secondary text-secondary-foreground border border-border",
  medium: "bg-primary/10 text-primary border border-primary/30",
  high: "bg-warning/15 text-warning border border-warning/30",
  critical: "bg-destructive/15 text-destructive border border-destructive/30",
};

export const difficultyLabels: Record<string, string> = {
  easy: "Fácil",
  medium: "Médio",
  hard: "Difícil",
};

export const taskTypes = ["BE", "FE", "DB", "N8N"] as const;

export const taskTypeColors: Record<string, string> = {
  BE: "bg-primary/10 text-primary border border-primary/30",
  FE: "bg-info/10 text-info border border-info/30",
  DB: "bg-warning/15 text-warning border border-warning/30",
  N8N: "bg-destructive/10 text-destructive border border-destructive/30",
};

/** Selo vermelho das atividades que são bug. Não aparece em tarefa comum. */
export function BugBadge({ kind, className, compact }: { kind?: string | null; className?: string; compact?: boolean }) {
  if (kind !== "bug") return null;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 rounded border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-xs font-semibold text-destructive",
        className
      )}
      title="Bug: correção de erro"
    >
      <Bug className="h-3 w-3" aria-hidden />
      {!compact && "Bug"}
    </span>
  );
}

export function TypeBadge({ type, className }: { type?: string | null; className?: string }) {
  if (!type) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center px-1.5 py-0.5 text-xs font-semibold rounded",
        taskTypeColors[type],
        className
      )}
    >
      {type}
    </span>
  );
}
