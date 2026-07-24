import { cn } from "@/lib/utils";

export const statusLabels: Record<string, string> = {
  backlog: "A Fazer",
  in_progress: "Fazendo",
  testing: "Testando",
  done: "Concluído",
};

export const statusOrder = ["backlog", "in_progress", "testing", "done"] as const;

export const statusBadgeColors: Record<string, string> = {
  backlog: "bg-secondary text-secondary-foreground border border-border",
  in_progress: "bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30",
  testing: "bg-warning/15 text-warning border border-warning/30",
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
  BE: "bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30",
  FE: "bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/30",
  DB: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30",
  N8N: "bg-pink-500/15 text-pink-600 dark:text-pink-400 border border-pink-500/30",
};

export function TypeBadge({ type, className }: { type?: string | null; className?: string }) {
  if (!type) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded uppercase tracking-wide",
        taskTypeColors[type],
        className
      )}
    >
      {type}
    </span>
  );
}
