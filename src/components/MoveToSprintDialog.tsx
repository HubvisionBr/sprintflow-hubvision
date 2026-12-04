import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRightLeft } from "lucide-react";
import { format } from "date-fns";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { parseLocalDate } from "@/lib/utils";
import { MOVE_JUSTIFICATION_MIN, fetchOpenSprints, moveNeedsJustification } from "@/lib/task-events";

export type MovableTask = { id: string; title: string; project_id?: string | null; sprint_id?: string | null };

const BACKLOG = "__backlog__";
const shortDate = (d: string | null) => (d ? format(parseLocalDate(d)!, "dd/MM") : "?");

/**
 * Janela "Mover para outra sprint" (ou "Planejar na sprint", quando a tarefa está no
 * backlog). Mostra as sprints abertas do projeto e pede justificativa quando a regra exige:
 * sempre ao sair de uma sprint; do backlog, só se a sprint de destino já começou.
 */
export function MoveToSprintDialog({
  task,
  loading,
  onOpenChange,
  onConfirm,
}: {
  task: MovableTask | null;
  loading?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (sprintId: string | null, justification: string) => void;
}) {
  const open = !!task;
  const [target, setTarget] = useState("");
  const [justification, setJustification] = useState("");

  useEffect(() => {
    if (open) {
      setTarget("");
      setJustification("");
    }
  }, [open, task?.id]);

  const { data: sprints = [] } = useQuery({
    queryKey: ["open-sprints", task?.project_id],
    queryFn: () => fetchOpenSprints(task!.project_id!),
    enabled: open && !!task?.project_id,
  });

  const fromSprint = task?.sprint_id ?? null;
  const options = sprints.filter((s) => s.id !== fromSprint);
  const targetSprint = target && target !== BACKLOG ? sprints.find((s) => s.id === target) ?? null : null;
  const needs = !!target && moveNeedsJustification(fromSprint, target === BACKLOG ? null : targetSprint);
  const length = justification.trim().length;
  const valid = !!target && (!needs || length >= MOVE_JUSTIFICATION_MIN) && (length === 0 || length >= MOVE_JUSTIFICATION_MIN);

  const planning = !fromSprint;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowRightLeft className="h-5 w-5 text-primary" />
            {planning ? "Planejar na sprint" : "Mover para outra sprint"}
          </DialogTitle>
          <DialogDescription>"{task?.title}"</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Para onde?</Label>
            <Select value={target} onValueChange={setTarget}>
              <SelectTrigger>
                <SelectValue placeholder={options.length || fromSprint ? "Escolha o destino" : "Nenhuma sprint aberta"} />
              </SelectTrigger>
              <SelectContent>
                {options.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.title} · {shortDate(s.start_date)} a {shortDate(s.end_date)}
                  </SelectItem>
                ))}
                {fromSprint && <SelectItem value={BACKLOG}>Backlog do projeto (sem sprint)</SelectItem>}
              </SelectContent>
            </Select>
          </div>

          {target && (
            <div className="space-y-2">
              <Label htmlFor="move-justification">
                Justificativa {needs ? <span className="text-destructive">*</span> : <span className="text-muted-foreground">(opcional)</span>}
              </Label>
              <Textarea
                id="move-justification"
                rows={3}
                maxLength={1000}
                placeholder="Ex: Prioridade mudou; o cliente pediu para entregar antes."
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {needs
                  ? planning
                    ? "A sprint já começou: entrar agora é mudança de escopo e precisa de justificativa."
                    : "Toda troca de sprint fica registrada em Movimentações, com quem mudou e o motivo."
                  : "A sprint ainda não começou: é planejamento, a justificativa é opcional."}
                {length > 0 && length < MOVE_JUSTIFICATION_MIN && ` Mínimo de ${MOVE_JUSTIFICATION_MIN} caracteres.`}
              </p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancelar
          </Button>
          <Button disabled={!valid || loading} onClick={() => onConfirm(target === BACKLOG ? null : target, justification.trim())}>
            {loading ? "Movendo..." : planning ? "Planejar" : "Mover"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
