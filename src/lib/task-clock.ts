import { supabase } from "@/integrations/supabase/client";
import { isMissingFunction } from "@/lib/plan-origin";

/**
 * Relógio da atividade: conta em "Fazendo", só dentro do expediente. Quem conta e fecha a conta
 * é o banco (migration 20270109000000_relogio); aqui só se mostra e se retoma.
 */
export type TaskClock = {
  /** Contando desde; null = parado. */
  running_since: string | null;
  /** Minutos do relógio ainda não somados à atividade. */
  clock: number;
  /** O que preencher: o que a atividade já tinha + o relógio. */
  minutes: number;
  /** Passou de um dia de trabalho: pode ter sido esquecida em Fazendo. */
  needs_review: boolean;
  /** Em Fazendo, com o relógio parado e na mão de quem está logado. */
  can_resume: boolean;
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

export async function resumeTaskClock(id: string) {
  const { error } = await supabase.rpc("resume_task_clock", { _item_id: id });
  if (error) throw error;
}

/** O valor que já vem no campo. Esquecida em Fazendo não preenche: a pessoa confere antes. */
export const clockPrefill = (c: TaskClock | null | undefined) => (c && c.clock > 0 && !c.needs_review ? String(c.minutes) : "");

/** Em Fazendo sem contar. Banco sem a migration (undefined) não mostra nada. */
export const isClockStopped = (t: { status: string; clock_started_at?: string | null }) =>
  t.status === "in_progress" && t.clock_started_at === null;
