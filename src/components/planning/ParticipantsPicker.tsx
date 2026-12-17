import { useMemo } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { UserAvatar } from "@/components/UserAvatar";
import { profileLabel, type Profile } from "@/hooks/useProfiles";
import { availableMinutes, participantsMinutes, planningPeople, type PlanningPeriod } from "@/lib/planning";
import { DEFAULT_CAPACITY, type WorkCapacity } from "@/lib/work-capacity";
import { cn } from "@/lib/utils";
import { formatMinutes } from "@/lib/work-time";

const NO_ADJUSTMENTS = new Map<string, number>();
const hours = (m: number) => (m ? formatMinutes(m) : "0h");

/** Quem participa do planning: uma linha por pessoa ativa, com as horas dela e o total embaixo. */
export function ParticipantsPicker({
  profiles,
  period,
  adjustments = NO_ADJUSTMENTS,
  value,
  onChange,
  disabled,
}: {
  profiles: (Profile & Partial<WorkCapacity>)[];
  period: PlanningPeriod;
  /** Horas ajustadas só neste planning (folga, férias). */
  adjustments?: Map<string, number>;
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const people = useMemo(
    () => planningPeople(profiles, null).sort((a, b) => profileLabel(a).localeCompare(profileLabel(b), "pt-BR")),
    [profiles]
  );
  const capacities = useMemo(
    () =>
      new Map<string, WorkCapacity>(
        profiles.map((p) => [
          p.id,
          {
            work_minutes_per_day: p.work_minutes_per_day ?? DEFAULT_CAPACITY.work_minutes_per_day,
            work_days: p.work_days ?? DEFAULT_CAPACITY.work_days,
          },
        ])
      ),
    [profiles]
  );
  const total = participantsMinutes(value, capacities, period, adjustments);

  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        {people.map((p) => {
          const on = value.includes(p.id);
          return (
            <label
              key={p.id}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors",
                on ? "border-primary bg-primary/5" : "bg-card hover:border-primary/50",
                disabled && "pointer-events-none opacity-60"
              )}
            >
              <Checkbox
                checked={on}
                disabled={disabled}
                onCheckedChange={() => onChange(on ? value.filter((id) => id !== p.id) : [...value, p.id])}
                aria-label={profileLabel(p)}
              />
              <UserAvatar profile={p} className="h-6 w-6 text-[10px]" />
              <span className="min-w-0 flex-1 truncate">{profileLabel(p)}</span>
              <span className={cn("shrink-0 text-xs tabular-nums", on ? "text-foreground" : "text-muted-foreground")}>
                {hours(availableMinutes(p.id, capacities, period, adjustments).minutes)}
              </span>
            </label>
          );
        })}
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {value.length ? (
          <>
            {value.length} {value.length === 1 ? "participante" : "participantes"} ·{" "}
            <span className="font-medium tabular-nums text-foreground">{hours(total)}</span> disponíveis no planning
          </>
        ) : (
          <span className="text-destructive">Escolha pelo menos um participante.</span>
        )}
      </p>
    </div>
  );
}
