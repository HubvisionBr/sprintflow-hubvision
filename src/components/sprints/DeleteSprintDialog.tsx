import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { notifyError } from "@/lib/errors";
import { SPRINT_QUERY_KEYS, deleteSprint } from "@/lib/team-sprints";

/**
 * Excluir sprint: as tarefas dela voltam para o backlog de cada projeto (nunca são
 * apagadas). Pede o motivo, que fica em Movimentações.
 */
export function DeleteSprintDialog({
  sprint,
  projectCount = 1,
  onOpenChange,
  onDeleted,
}: {
  sprint: { id: string; title: string } | null;
  projectCount?: number;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
}) {
  const queryClient = useQueryClient();
  const [why, setWhy] = useState("");
  useEffect(() => {
    if (sprint) setWhy("");
  }, [sprint]);

  const remove = useMutation({
    mutationFn: () => deleteSprint(sprint!.id, why),
    onSuccess: (moved) => {
      for (const key of SPRINT_QUERY_KEYS) queryClient.invalidateQueries({ queryKey: key });
      toast.success(
        moved ? `Sprint excluída. ${moved} tarefa${moved > 1 ? "s voltaram" : " voltou"} para o backlog.` : "Sprint excluída."
      );
      onDeleted?.();
      onOpenChange(false);
    },
    onError: (e) => notifyError(e),
  });

  return (
    <Dialog open={!!sprint} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Trash2 className="h-5 w-5 text-destructive" /> Excluir "{sprint?.title}"?
          </DialogTitle>
          <DialogDescription>
            As tarefas desta sprint voltam para o backlog do projeto de cada uma; nenhuma tarefa é apagada.
            Sprint com tarefa concluída não pode ser excluída (perderia o histórico): encerre a sprint.
            {projectCount > 1 && ` Esta sprint é da equipe: some para os ${projectCount} projetos dela.`}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="delete-sprint-why">
            Motivo <span className="text-destructive">*</span>
          </Label>
          <Textarea
            id="delete-sprint-why"
            rows={2}
            value={why}
            onChange={(e) => setWhy(e.target.value)}
            placeholder="Ex: Sprint criada por engano."
          />
          <p className="text-xs text-muted-foreground">Fica registrado em Movimentações para cada tarefa que voltar.</p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={remove.isPending}>
            Cancelar
          </Button>
          <Button variant="destructive" disabled={why.trim().length < 10 || remove.isPending} onClick={() => remove.mutate()}>
            {remove.isPending ? "Excluindo..." : "Excluir sprint"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
