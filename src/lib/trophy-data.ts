import { supabase } from "@/integrations/supabase/client";
import {
  seasonTrophies,
  type Trophy,
  type TrophyCompletion,
  type TrophyTask,
} from "@/lib/sprint-trophies";

export const TROPHY_TASK_COLUMNS =
  "id, title, status, priority, difficulty_level, task_type, assignee_id, user_id, actual_hours, depends_on_task_id, created_at, updated_at";

/** Nome curto para mostrar ao lado de um título: a parte antes do @ do e-mail. */
export const shortName = (email?: string | null) => (email ? email.split("@")[0] : "Alguém do time");

/** Momentos em que cada tarefa chegou em "Concluído", em lotes (o .in() tem limite de tamanho de URL). */
export async function fetchCompletions(taskIds: string[]): Promise<TrophyCompletion[]> {
  const completions: TrophyCompletion[] = [];
  for (let i = 0; i < taskIds.length; i += 200) {
    const { data, error } = await supabase
      .from("roadmap_item_activity")
      .select("roadmap_item_id, user_id, created_at")
      .eq("action", "status_change")
      .eq("to_value", "done")
      .in("roadmap_item_id", taskIds.slice(i, i + 200));
    if (error) throw error;
    completions.push(...((data ?? []) as TrophyCompletion[]));
  }
  return completions;
}

export async function fetchSprintTrophyData(sprintId: string) {
  const { data: tasks, error } = await supabase
    .from("roadmap_items")
    .select(TROPHY_TASK_COLUMNS)
    .eq("sprint_id", sprintId);
  if (error) throw error;
  const list = (tasks ?? []) as TrophyTask[];
  return { tasks: list, completions: await fetchCompletions(list.map((t) => t.id)) };
}

export type Season = {
  /** Primeiro dia do mês da temporada. */
  start: Date;
  end: Date;
  trophies: Trophy[];
  deliveries: number;
};

/** Temporada atual (mês corrente) e a anterior, com os campeões já definidos. */
export async function fetchSeasons(now = new Date()): Promise<{ current: Season; previous: Season }> {
  const currentStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const previousStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  // Toda tarefa concluída desde o começo do mês passado foi atualizada depois disso.
  const tasks: TrophyTask[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from("roadmap_items")
      .select(TROPHY_TASK_COLUMNS)
      .eq("status", "done")
      .gte("updated_at", previousStart.toISOString())
      .order("updated_at", { ascending: true })
      .range(offset, offset + 999);
    if (error) throw error;
    tasks.push(...((data ?? []) as TrophyTask[]));
    if (!data || data.length < 1000) break;
  }
  const completions = await fetchCompletions(tasks.map((t) => t.id));

  const season = (start: Date, end: Date): Season => ({
    start,
    end,
    ...seasonTrophies(tasks, completions, start, end),
  });
  return {
    current: season(currentStart, nextStart),
    previous: season(previousStart, currentStart),
  };
}
