import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { WorkTimeUnit } from "@/lib/work-time";

/** Seletor Minutos | Horas para as telas de métricas. */
export function WorkTimeUnitToggle({ value, onChange }: { value: WorkTimeUnit; onChange: (unit: WorkTimeUnit) => void }) {
  return (
    <ToggleGroup
      type="single"
      size="sm"
      variant="outline"
      value={value}
      onValueChange={(v) => v && onChange(v as WorkTimeUnit)}
      aria-label="Ver tempo apontado em"
      className="shrink-0"
    >
      <ToggleGroupItem value="min" className="h-9 px-3 text-xs" title="Tempo apontado em minutos">
        Minutos
      </ToggleGroupItem>
      <ToggleGroupItem value="h" className="h-9 px-3 text-xs" title="Tempo apontado em horas">
        Horas
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
