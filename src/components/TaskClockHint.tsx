import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pause, Play, Timer, TimerOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { notifyError } from "@/lib/errors";
import { setTaskClock, timeLines, type TaskClock } from "@/lib/task-clock";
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
      for (const key of ["task-clock", "task-clock-minutes", "my-tasks", "roadmap_items"]) qc.invalidateQueries({ queryKey: [key] });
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


/**
 * Tempo gasto em duas linhas: o que a pessoa informou (é o que vale em horas e relatórios) e o
 * que o relógio mediu, só como referência. Sem nenhum dos dois, mostra "Não informado".
 */
export function TimeSpentLines({
  informed,
  clock,
  className,
}: {
  informed: number | null | undefined;
  clock: number | null | undefined;
  className?: string;
}) {
  const t = timeLines(informed, clock);
  return (
    <div className={cn("space-y-0.5", className)}>
      <p>
        {t.informed != null ? (
          <>
            <span className="font-medium tabular-nums">{formatMinutes(t.informed)}</span>
            <span className="text-muted-foreground"> informado</span>
          </>
        ) : (
          <span className="text-muted-foreground">Não informado</span>
        )}
      </p>
      {t.clock != null && (
        <p className="flex items-center gap-1 text-xs text-muted-foreground" title="Medido pelo relógio, só dentro do expediente. Vale sempre o tempo informado.">
          <Timer className="h-3 w-3 shrink-0" aria-hidden />
          <span className="tabular-nums">{formatMinutes(t.clock)}</span> pelo relógio
        </p>
      )}
    </div>
  );
}
