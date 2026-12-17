import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pause, Play, Timer, TimerOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { notifyError } from "@/lib/errors";
import { setTaskClock, type TaskClock } from "@/lib/task-clock";
import { cn } from "@/lib/utils";
import { formatMinutes } from "@/lib/work-time";

/** Embaixo do campo de minutos: de onde veio o número. */
export function TaskClockHint({ clock }: { clock: TaskClock | null | undefined }) {
  if (!clock?.clock) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Preenchido pelo relógio, só com o tempo dentro do expediente
      {clock.minutes > clock.clock && ` e somado aos ${formatMinutes(clock.minutes - clock.clock)} que já havia`}. Corrija se
      não foi isso.
    </p>
  );
}

/** Nos cartões: o tempo da atividade pelo relógio, contando ou parado. */
export function ClockBadge({ running, minutes }: { running: boolean; minutes: number }) {
  if (!running && !minutes) return <ClockStoppedBadge />;
  const Icon = running ? Timer : TimerOff;
  return (
    <span
      title={running ? "Relógio contando" : "Relógio parado. Abra a atividade para retomar."}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-medium tabular-nums",
        running ? "border-success/30 bg-success/10 text-success" : "border-warning/30 bg-warning/10 text-warning"
      )}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {minutes ? formatMinutes(minutes) : "0 min"}
      {!running && " · parado"}
    </span>
  );
}

export function ClockStoppedBadge() {
  return (
    <span
      title="Em Fazendo, mas sem contar o tempo. Abra a atividade para retomar."
      className="inline-flex shrink-0 items-center gap-1 rounded border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-xs font-medium text-warning"
    >
      <TimerOff className="h-3 w-3" aria-hidden />
      Relógio parado
    </span>
  );
}

/** Pausar ou retomar o relógio de uma atividade da pessoa logada. */
export function ClockToggle({ taskId, title, running, onChanged }: { taskId: string; title: string; running: boolean; onChanged?: () => void }) {
  const qc = useQueryClient();
  const toggle = useMutation({
    mutationFn: () => setTaskClock(taskId, !running),
    onSuccess: () => {
      for (const key of ["task-clock", "my-tasks", "roadmap_items"]) qc.invalidateQueries({ queryKey: [key] });
      onChanged?.();
      toast.success(running ? "Relógio pausado" : "Relógio contando", { duration: 1500 });
    },
    onError: (err) => notifyError(err),
  });
  const Icon = running ? Pause : Play;
  const label = running ? "Pausar" : "Retomar";
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className={running ? "shrink-0" : "shrink-0 border-warning/40 text-warning hover:text-warning"}
      disabled={toggle.isPending}
      onClick={() => toggle.mutate()}
      aria-label={`${label} o relógio de ${title}`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {label}
    </Button>
  );
}
