import { supabase } from "@/integrations/supabase/client";
import { isMissingFunction } from "@/lib/plan-origin";

/**
 * Relógio da atividade: conta em "Fazendo", só dentro do expediente, e pausa no fim do dia. Quem conta e fecha a conta
 * é o banco (migration 20270109000000_relogio); aqui só se mostra e se retoma.
 */
export type TaskClock = {
  /** Contando desde; null = parado. */
  running_since: string | null;
  /** Minutos do relógio ainda não somados à atividade. */
  clock: number;
  /** O que preencher: o que a atividade já tinha + o relógio. */
  minutes: number;
  /** Em Fazendo e na mão de quem está logado: pode pausar e retomar. */
  can_control: boolean;
  /** Os minutos gravados vieram do relógio. */
  measured: boolean;
};

/** null = banco ainda sem o relógio, ou atividade que a pessoa não enxerga. */
export async function fetchTaskClock(id: string): Promise<TaskClock | null> {
  const { data, error } = await supabase.rpc("task_clock", { _item_id: id });
  if (error) {
    if (isMissingFunction(error)) return null;
    throw error;
  }
  return data as unknown as TaskClock | null;
}

export async function setTaskClock(id: string, run: boolean) {
  const { error } = await supabase.rpc("set_task_clock", { _item_id: id, _run: run });
  if (error) throw error;
}

/** O valor que já vem no campo. */
export const clockPrefill = (c: TaskClock | null | undefined) => (c && c.clock > 0 ? String(c.minutes) : "");

/** Em Fazendo sem contar. Banco sem a migration (undefined) não mostra nada. */
export const isClockStopped = (t: { status: string; clock_started_at?: string | null }) =>
  t.status === "in_progress" && t.clock_started_at === null;

/**
 * Total que o relógio mediu na atividade (migration 20270114000000_tempo_do_relogio), só como
 * referência: o que vale é sempre o tempo que a pessoa informou. null = banco sem a migration.
 */
export async function fetchClockMinutes(id: string): Promise<number | null> {
  const { data, error } = await supabase.rpc("task_clock_minutes", { _item_id: id });
  if (error) {
    if (isMissingFunction(error)) return null;
    throw error;
  }
  return data ?? null;
}

/** As duas linhas do tempo gasto: o informado (o que vale) e o do relógio (referência). */
export function timeLines(informed: number | null | undefined, clock: number | null | undefined) {
  const hasInformed = informed != null && informed > 0;
  const hasClock = clock != null && clock > 0;
  return { informed: hasInformed ? informed : null, clock: hasClock ? clock : null, show: hasInformed || hasClock };
}
