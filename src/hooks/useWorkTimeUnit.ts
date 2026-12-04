import { useState } from "react";
import { readWorkTimeUnit, saveWorkTimeUnit, type WorkTimeUnit } from "@/lib/work-time";

/** Unidade escolhida para ver o tempo apontado, lembrada no navegador de cada pessoa. */
export function useWorkTimeUnit() {
  const [unit, setUnitState] = useState<WorkTimeUnit>(readWorkTimeUnit);
  const setUnit = (next: WorkTimeUnit) => {
    setUnitState(next);
    saveWorkTimeUnit(next);
  };
  return [unit, setUnit] as const;
}
