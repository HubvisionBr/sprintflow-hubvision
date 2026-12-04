import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MoveToSprintDialog, type MovableTask } from "@/components/MoveToSprintDialog";
import { notifyError } from "@/lib/errors";
import { moveTaskToSprint } from "@/lib/task-events";

/** Chaves de cache que mudam quando uma tarefa troca de sprint. */
const KEYS = [
  ["roadmap_items"],
  ["project_tasks"],
  ["sprint_tasks_summary"],
  ["task-meta"],
  ["task-events"],
  ["my-tasks"],
  ["my-pending-tasks"],
  ["log-entries"],
];

/** "Mover para outra sprint" / "Planejar na sprint", com a janela pronta. */
export function useMoveToSprint(opts: { onMoved?: (taskId: string, sprintId: string | null) => void } = {}) {
  const queryClient = useQueryClient();
  const [task, setTask] = useState<MovableTask | null>(null);

  const move = useMutation({
    mutationFn: ({ id, sprintId, justification }: { id: string; sprintId: string | null; justification: string }) =>
      moveTaskToSprint(id, sprintId, justification),
    onSuccess: (_d, vars) => {
      setTask(null);
      for (const key of KEYS) queryClient.invalidateQueries({ queryKey: key });
      toast.success(vars.sprintId ? "Tarefa movida para a sprint." : "Tarefa voltou para o backlog do projeto.");
      opts.onMoved?.(vars.id, vars.sprintId);
    },
    onError: (e) => notifyError(e),
  });

  const dialog = (
    <MoveToSprintDialog
      task={task}
      loading={move.isPending}
      onOpenChange={(v) => !v && setTask(null)}
      onConfirm={(sprintId, justification) => task && move.mutate({ id: task.id, sprintId, justification })}
    />
  );

  return { startMove: (t: MovableTask) => setTask(t), dialog };
}
