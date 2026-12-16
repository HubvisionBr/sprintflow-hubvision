import { TimerOff } from "lucide-react";
import { formatMinutes } from "@/lib/work-time";
import type { TaskClock } from "@/lib/task-clock";

/** Embaixo do campo de minutos: de onde veio o número, ou por que ele não veio. */
export function TaskClockHint({ clock, onUse }: { clock: TaskClock | null | undefined; onUse: (minutes: string) => void }) {
  if (!clock?.clock) return null;
  if (clock.needs_review)
    return (
      <p className="text-xs text-warning">
        O relógio marcou {formatMinutes(clock.clock)}, mais que um dia de trabalho. A atividade pode ter ficado esquecida em
        Fazendo: informe o tempo real ou{" "}
        <button type="button" className="font-medium underline underline-offset-2" onClick={() => onUse(String(clock.minutes))}>
          use {formatMinutes(clock.minutes)}
        </button>
        .
      </p>
    );
  return (
    <p className="text-xs text-muted-foreground">
      Preenchido pelo relógio, só com o tempo dentro do expediente
      {clock.minutes > clock.clock && ` e somado aos ${formatMinutes(clock.minutes - clock.clock)} que já havia`}. Corrija se
      não foi isso.
    </p>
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
