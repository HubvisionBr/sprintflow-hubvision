import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Wrench } from "lucide-react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MinutesInput } from "@/components/MinutesInput";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { notifyError } from "@/lib/errors";
import { adjustClosedTask, fetchClosedWeek } from "@/lib/my-week";
import { statusLabels } from "@/lib/task-constants";
import { formatMinutes, parseMinutesInput } from "@/lib/work-time";

/** Enviar para teste passa pelas perguntas do QA: aqui "Testando" só aparece se ela já está lá. */
const statusesFor = (current: string) =>
  ["backlog", "in_progress", "testing", "done"].filter((s) => s !== "testing" || current === "testing");

/**
 * Aviso no detalhe da tarefa quando ela é de uma semana já fechada no Planning: status,
 * tempo e sprint ficam travados. O Admin tem "Ajustar semana fechada" (com motivo).
 */
export function ClosedWeekNotice({
  task,
  onAdjusted,
}: {
  task: { id: string; sprint_id?: string | null; status: string; actual_minutes?: number | null };
  onAdjusted?: () => void;
}) {
  const { data: isAdmin } = useIsAdmin();
  const [open, setOpen] = useState(false);
  const { data: week } = useQuery({
    queryKey: ["closed-week", task.sprint_id],
    queryFn: () => fetchClosedWeek(task.sprint_id!),
    enabled: !!task.sprint_id,
    meta: { silent: true },
    retry: false,
    staleTime: 60_000,
  });

  if (!week) return null;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-info/30 bg-info/5 px-3 py-2.5 text-sm">
      <Lock className="h-4 w-4 shrink-0 text-info" />
      <p className="min-w-0 flex-1 text-info">
        <strong>Semana fechada ({week}).</strong> Status, tempo e sprint desta tarefa não mudam mais
        {isAdmin ? ". Como Admin, você pode ajustar com motivo." : ". Se precisar corrigir, fale com o Admin."}
      </p>
      {isAdmin && (
        <Button size="sm" variant="outline" className="h-8" onClick={() => setOpen(true)}>
          <Wrench className="mr-1.5 h-3.5 w-3.5" /> Ajustar semana fechada
        </Button>
      )}
      {isAdmin && <AdjustDialog open={open} onOpenChange={setOpen} task={task} week={week} onAdjusted={onAdjusted} />}
    </div>
  );
}

function AdjustDialog({
  open,
  onOpenChange,
  task,
  week,
  onAdjusted,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  task: { id: string; status: string; actual_minutes?: number | null };
  week: string;
  onAdjusted?: () => void;
}) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState(task.status);
  const [minutes, setMinutes] = useState("");
  const [why, setWhy] = useState("");

  useEffect(() => {
    if (!open) return;
    setStatus(statusesFor(task.status).includes(task.status) ? task.status : "backlog");
    setMinutes(task.actual_minutes != null ? String(task.actual_minutes) : "");
    setWhy("");
  }, [open, task.status, task.actual_minutes]);

  const parsed = minutes.trim() ? parseMinutesInput(minutes) : null;
  const minutesInvalid = minutes.trim() !== "" && parsed == null;
  const needsMinutes = status === "done" && !(parsed && parsed > 0);
  const changed = status !== task.status || (parsed ?? null) !== (task.actual_minutes ?? null);

  const save = useMutation({
    mutationFn: () =>
      adjustClosedTask(
        task.id,
        { status: status !== task.status ? status : null, actual_minutes: parsed !== (task.actual_minutes ?? null) ? parsed : null },
        why
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["task-events"] });
      onAdjusted?.();
      toast.success("Ajuste salvo e registrado em Movimentações.");
      onOpenChange(false);
    },
    onError: (e) => notifyError(e),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wrench className="h-5 w-5 text-primary" /> Ajustar semana fechada
          </DialogTitle>
          <DialogDescription>Semana {week}. O ajuste e o motivo ficam registrados em Movimentações.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statusesFor(task.status).map((s) => (
                  <SelectItem key={s} value={s}>
                    {statusLabels[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="closed-week-minutes">Tempo gasto (minutos)</Label>
            <MinutesInput id="closed-week-minutes" value={minutes} onChange={setMinutes} />
            {task.actual_minutes != null && (
              <p className="text-xs text-muted-foreground">Hoje: {formatMinutes(task.actual_minutes)}</p>
            )}
            {needsMinutes && <p className="text-xs text-destructive">Para Concluído, informe o tempo gasto.</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="closed-week-why">
              Motivo <span className="text-destructive">*</span>
            </Label>
            <Textarea
              id="closed-week-why"
              rows={2}
              value={why}
              onChange={(e) => setWhy(e.target.value)}
              placeholder="Ex: Tempo lançado errado, a pessoa avisou na segunda."
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button
            onClick={() => save.mutate()}
            disabled={!changed || minutesInvalid || needsMinutes || why.trim().length < 10 || save.isPending}
          >
            {save.isPending ? "Salvando..." : "Salvar ajuste"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
