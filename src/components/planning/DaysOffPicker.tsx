import { workDaysBetween } from "@/lib/planning";
import { cn } from "@/lib/utils";

/**
 * Feriados / dias sem trabalho do planning: um botão por dia útil (seg a sex) entre o início
 * e o fim, com a data ("Seg 08/12"). O valor são as datas "yyyy-MM-dd" marcadas.
 */
export function DaysOffPicker({
  start,
  end,
  value,
  onToggle,
  disabled,
}: {
  start: string;
  end: string;
  value: string[];
  onToggle: (date: string) => void;
  disabled?: boolean;
}) {
  const days = workDaysBetween(start, end);
  if (!days.length) return <p className="text-xs text-muted-foreground">Nenhum dia útil no intervalo.</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {days.map((d) => {
        const off = value.includes(d.date);
        return (
          <button
            key={d.date}
            type="button"
            aria-pressed={off}
            disabled={disabled}
            onClick={() => onToggle(d.date)}
            title={off ? "Dia sem trabalho (clique para tirar)" : "Marcar como feriado"}
            className={cn(
              "h-10 min-w-14 rounded-md border px-2 text-center text-xs leading-tight transition-colors",
              off ? "border-destructive/40 bg-destructive/10 text-destructive" : "bg-card hover:border-primary/50"
            )}
          >
            <span className="block font-semibold">{d.name}</span>
            <span className={cn("block tabular-nums", off ? "line-through" : "text-muted-foreground")}>{d.label}</span>
          </button>
        );
      })}
    </div>
  );
}
