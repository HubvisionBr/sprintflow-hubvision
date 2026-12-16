import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { MinutesInput } from "@/components/MinutesInput";
import { TaskClockHint } from "@/components/TaskClockHint";
import { clockPrefill, fetchTaskClock } from "@/lib/task-clock";
import { parseMinutesInput } from "@/lib/work-time";

interface CompleteTaskDialogProps {
  open: boolean;
  taskId: string | null | undefined;
  taskTitle: string;
  loading?: boolean;
  onOpenChange: (open: boolean) => void;
  /** Minutos inteiros (> 0), ou undefined quando a pessoa aceitou o relógio: aí o banco preenche. */
  onConfirm: (actualMinutes: number | undefined) => void;
}

export function CompleteTaskDialog({
  open,
  taskId,
  taskTitle,
  loading,
  onOpenChange,
  onConfirm,
}: CompleteTaskDialogProps) {
  // null = a pessoa ainda não mexeu: vale o relógio.
  const [typed, setTyped] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    setTyped(null);
  }
  // Se o relógio falhar, a pessoa informa os minutos como sempre.
  const { data: clock } = useQuery({
    queryKey: ["task-clock", taskId, "complete"],
    queryFn: () => fetchTaskClock(taskId!),
    enabled: open && !!taskId,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const prefill = clockPrefill(clock);
  const minutes = typed ?? prefill;

  const parsed = parseMinutesInput(minutes);
  const isValid = parsed != null && parsed > 0;

  const handleConfirm = () => {
    if (!isValid) return;
    onConfirm(prefill && minutes === prefill ? undefined : parsed);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Concluir tarefa</DialogTitle>
          <DialogDescription>
            {prefill ? "Confira" : "Informe"} quantos minutos foram gastos em &quot;{taskTitle}&quot; para movê-la para Concluído.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="actual-minutes">Minutos gastos</Label>
          <MinutesInput
            id="actual-minutes"
            autoFocus
            value={minutes}
            onChange={setTyped}
            onEnter={handleConfirm}
          />
          <TaskClockHint clock={clock} onUse={setTyped} />
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancelar
          </Button>
          <Button onClick={handleConfirm} disabled={!isValid || loading}>
            Concluir tarefa
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
