import { supabase } from "@/integrations/supabase/client";
import { estimatedMinutes, workedMinutes } from "@/lib/work-time";
import { weekPlanOf, type PlanTask } from "@/lib/plan-origin";
import { progressWithTesting } from "@/lib/qa";

/** A semana do planning em andamento, vista pela pessoa logada. */
export type MyWeekInfo = {
  id: string;
  week_start: string;
  week_end: string;
  /** Sem uso desde 20261226000000_planning_datas (veja days_off_dates). */
  days_off: number[];
  /** Feriados do planning ("yyyy-MM-dd"). Banco sem a migration 20261226: ausente. */
  days_off_dates?: string[];
  notes: string | null;
  sprint_id: string | null;
  finalized_at: string | null;
  available_minutes: number;
};

/** null = não há planning em andamento (ou o banco ainda não tem a migration). */
export async function fetchMyWeek() {
  const { data, error } = await supabase.rpc("my_week");
  if (error) throw error;
  return (data as unknown as MyWeekInfo | null) ?? null;
}

/** "30/11 a 04/12" se a sprint é de uma semana fechada; null se não for. */
export async function fetchClosedWeek(sprintId: string) {
  const { data, error } = await supabase.rpc("closed_week_of_sprint", { _sprint_id: sprintId });
  if (error) return null;
  return (data as string | null) || null;
}

/** Admin: muda status e/ou tempo gasto de uma tarefa de semana fechada, com motivo. */
export async function adjustClosedTask(taskId: string, change: { status: string | null; actual_minutes: number | null }, justification: string) {
  const { error } = await supabase.rpc("admin_adjust_closed_task", {
    _task_id: taskId,
    _status: change.status,
    _actual_minutes: change.actual_minutes,
    _justification: justification.trim(),
  });
  if (error) throw error;
}

type WeekTask = PlanTask & {
  status: string;
  estimated_minutes?: number | null;
  estimated_hours?: number | null;
  actual_minutes?: number | null;
  actual_hours?: number | null;
  added_after_sprint_start?: boolean | null;
};

/** Números da semana da pessoa: tarefas, concluídas, estimado, gasto e não planejadas. */
export function weekTotals(tasks: WeekTask[]) {
  let estimated = 0;
  let worked = 0;
  let done = 0;
  let testing = 0;
  let unplanned = 0;
  for (const t of tasks) {
    estimated += estimatedMinutes(t) ?? 0;
    if (t.status === "done") {
      done++;
      worked += workedMinutes(t) ?? 0;
    }
    if (t.status === "testing") testing++;
    if (weekPlanOf(t) === "unplanned") unplanned++;
  }
  return { total: tasks.length, done, testing, percent: progressWithTesting(tasks).percent, estimated, worked, unplanned };
}
