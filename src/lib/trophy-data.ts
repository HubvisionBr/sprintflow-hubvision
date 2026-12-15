import { supabase } from "@/integrations/supabase/client";
import {
  seasonTrophies,
  type Trophy,
  type TrophyCompletion,
  type TrophyTask,
} from "@/lib/sprint-trophies";
import { scoreSeason, type QaTest, type Racer } from "@/lib/season-race";

export const TROPHY_TASK_COLUMNS =
  "id, title, status, priority, difficulty_level, task_type, assignee_id, user_id, actual_hours, actual_minutes, depends_on_task_id, created_at, updated_at, completed_at";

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
  /** Corrida do mês: quem pontuou, do primeiro ao último. */
  racers: Racer[];
};

/** Nome e foto de quem aparece no Hall (vem junto, para quem não enxerga todos os perfis). */
export type HallPerson = { id: string; email: string; display_name?: string | null; avatar_url?: string | null };

type HallData = { tasks: TrophyTask[]; completions: TrophyCompletion[]; tests: QaTest[]; people: HallPerson[] };

/**
 * Dados do Hall para a equipe toda, pela função `hall_of_fame_data` do banco: o ranking é o
 * mesmo para todo mundo, não só com os projetos de que a pessoa participa.
 * Devolve null se a função ainda não existe no banco (migration não aplicada).
 */
async function fetchHallData(since: Date): Promise<HallData | null> {
  const { data, error } = await supabase.rpc("hall_of_fame_data", { _since: since.toISOString() });
  if (error) {
    // PGRST202: função não encontrada no cache do PostgREST; 42883: não existe no banco.
    if (error.code === "PGRST202" || error.code === "42883") return null;
    throw error;
  }
  const d = (data ?? {}) as Partial<HallData>;
  return { tasks: d.tasks ?? [], completions: d.completions ?? [], tests: d.tests ?? [], people: d.people ?? [] };
}

/** Caminho antigo: só o que o RLS deixa a pessoa ver. */
async function fetchVisibleHallData(since: Date): Promise<HallData> {
  // Toda tarefa concluída desde o começo do mês passado foi atualizada depois disso.
  const tasks: TrophyTask[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from("roadmap_items")
      .select(TROPHY_TASK_COLUMNS)
      .eq("status", "done")
      .gte("updated_at", since.toISOString())
      .order("updated_at", { ascending: true })
      .range(offset, offset + 999);
    if (error) throw error;
    tasks.push(...((data ?? []) as TrophyTask[]));
    if (!data || data.length < 1000) break;
  }
  return { tasks, completions: await fetchCompletions(tasks.map((t) => t.id)), tests: [], people: [] };
}

/** Temporada atual (mês corrente) e a anterior, com os campeões já definidos. */
export async function fetchSeasons(
  now = new Date()
): Promise<{ current: Season; previous: Season; people: HallPerson[] }> {
  const currentStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const previousStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  const { tasks, completions, tests, people } =
    (await fetchHallData(previousStart)) ?? (await fetchVisibleHallData(previousStart));

  const season = (start: Date, end: Date): Season => ({
    start,
    end,
    ...seasonTrophies(tasks, completions, start, end),
    racers: scoreSeason(tasks, completions, tests, start, end),
  });
  return {
    current: season(currentStart, nextStart),
    previous: season(previousStart, currentStart),
    people,
  };
}
