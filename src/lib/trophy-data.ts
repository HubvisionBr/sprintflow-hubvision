import { supabase } from "@/integrations/supabase/client";
import type { TrophyCompletion, TrophyTask } from "@/lib/sprint-trophies";
import { seasonTitles, type SeasonData, type SeasonTitle } from "@/lib/season-titles";
import { scoreSeason, type Racer } from "@/lib/season-race";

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
  titles: SeasonTitle[];
  deliveries: number;
  /** Corrida do mês: quem pontuou, do primeiro ao último. */
  racers: Racer[];
};

/** Nome e foto de quem aparece no Hall (vem junto, para quem não enxerga todos os perfis). */
export type HallPerson = { id: string; email: string; display_name?: string | null; avatar_url?: string | null };

type HallData = SeasonData & { people: HallPerson[] };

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
  return { tasks: d.tasks ?? [], completions: d.completions ?? [], tests: d.tests ?? [], bugs: d.bugs ?? [], people: d.people ?? [] };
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
): Promise<{ current: Season; previous: Season; people: HallPerson[]; data: SeasonData }> {
  const currentStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const previousStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  // Um mês a mais: a Arrancada compara cada um com o próprio mês anterior.
  const beforeStart = new Date(now.getFullYear(), now.getMonth() - 2, 1);

  const { people, ...data } = (await fetchHallData(beforeStart)) ?? (await fetchVisibleHallData(beforeStart));

  const race = (start: Date, end: Date) => scoreSeason(data.tasks, data.completions, data.tests, start, end);
  const racers = { current: race(currentStart, nextStart), previous: race(previousStart, currentStart) };
  const season = (start: Date, end: Date, list: Racer[], before: Racer[]): Season => ({
    start,
    end,
    racers: list,
    titles: seasonTitles(data, start, end, list, before),
    deliveries: list.reduce((n, r) => n + r.entries.filter((e) => !e.key.startsWith("teste:")).length, 0),
  });
  return {
    current: season(currentStart, nextStart, racers.current, racers.previous),
    previous: season(previousStart, currentStart, racers.previous, race(beforeStart, previousStart)),
    people,
    // Os dados crus: a nota das moedas (src/lib/wallet.ts) usa os mesmos.
    data,
  };
}
