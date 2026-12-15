import type { TrophyCompletion, TrophyTask } from "@/lib/sprint-trophies";

/** Quanto vale cada coisa na corrida do mês. */
export const RACE_POINTS = {
  easy: 10,
  medium: 20,
  hard: 40,
  /** Aprovada no teste sem nenhuma reprovação. */
  firstTry: 10,
  /** Entregue até o prazo da tarefa ou, sem ele, até o fim da sprint. */
  onTime: 5,
  /** Registrada já concluída (pela IA ou depois de feita). */
  logged: 5,
  /** Atividade testada pelo QA, aprovando ou reprovando. */
  tested: 5,
} as const;

/** Só as primeiras do dia pontuam: quebrar uma tarefa em várias pequenas não compensa. */
export const DAILY_LIMIT = { easy: 4, logged: 4 } as const;

/** Entre criar e concluir em menos que isso, a tarefa só foi registrada, não passou pelo quadro. */
const LOGGED_MS = 2 * 60_000;

export type QaTest = { roadmap_item_id: string; title: string; user_id: string; created_at: string };

export type ScoreEntry = {
  key: string;
  title: string;
  at: Date;
  points: number;
  /** De onde vieram os pontos: "Média", "Aprovada de primeira"… */
  parts: string[];
};

export type Racer = { id: string; points: number; rank: number; entries: ScoreEntry[] };

const spDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Dia de Brasília, "2026-12-15": o limite diário e o prazo são os mesmos para todo mundo. */
const dayOf = (d: Date) => spDay.format(d);

const DIFFICULTY: Record<string, { points: number; label: string }> = {
  easy: { points: RACE_POINTS.easy, label: "Fácil" },
  medium: { points: RACE_POINTS.medium, label: "Média" },
  hard: { points: RACE_POINTS.hard, label: "Difícil" },
};
const NO_DIFFICULTY = { points: RACE_POINTS.easy, label: "Sem dificuldade" };

/** Pontos de cada pessoa entre `from` e `to`, do primeiro ao último; empate divide a posição. */
export function scoreSeason(
  tasks: TrophyTask[],
  completions: TrophyCompletion[],
  tests: QaTest[],
  from: Date,
  to: Date
): Racer[] {
  const last = new Map<string, TrophyCompletion>();
  for (const c of completions) {
    const cur = last.get(c.roadmap_item_id);
    if (!cur || new Date(c.created_at) > new Date(cur.created_at)) last.set(c.roadmap_item_id, c);
  }
  const inSeason = (d: Date) => d >= from && d < to;

  const byPerson = new Map<string, ScoreEntry[]>();
  const add = (id: string, entry: ScoreEntry) => byPerson.set(id, [...(byPerson.get(id) ?? []), entry]);

  const used = new Map<string, number>();
  /** Conta mais uma do dia e diz se ainda está dentro do limite. */
  const withinLimit = (kind: keyof typeof DAILY_LIMIT, id: string, at: Date) => {
    const key = `${kind}:${id}:${dayOf(at)}`;
    const n = (used.get(key) ?? 0) + 1;
    used.set(key, n);
    return n <= DAILY_LIMIT[kind];
  };

  const done = tasks
    .filter((t) => t.status === "done")
    .map((t) => ({ t, at: new Date(last.get(t.id)?.created_at ?? t.completed_at ?? t.updated_at) }))
    .filter(({ at }) => inSeason(at))
    .sort((a, b) => a.at.getTime() - b.at.getTime() || a.t.id.localeCompare(b.t.id));

  for (const { t, at } of done) {
    const owner = t.assignee_id ?? last.get(t.id)?.user_id ?? t.user_id;
    const entry = (points: number, parts: string[]) => add(owner, { key: t.id, title: t.title, at, points, parts });

    // Sem registro de conclusão, ela já nasceu concluída (a data pode ser só a da última edição).
    if (!last.has(t.id) || at.getTime() - new Date(t.created_at).getTime() < LOGGED_MS) {
      const ok = withinLimit("logged", owner, at);
      entry(ok ? RACE_POINTS.logged : 0, ok ? ["Registrada já pronta"] : ["Registrada já pronta", "acima do limite do dia"]);
      continue;
    }

    const level = DIFFICULTY[t.difficulty_level ?? ""] ?? NO_DIFFICULTY;
    if (level.points === RACE_POINTS.easy && !withinLimit("easy", owner, at)) {
      entry(0, [level.label, "acima do limite do dia"]);
      continue;
    }
    let points = level.points;
    const parts = [level.label];
    if (t.qa_approved_at && !t.qa_reject_count && t.qa_approved_by !== owner) {
      points += RACE_POINTS.firstTry;
      parts.push("Aprovada de primeira");
    }
    if (t.deadline && dayOf(at) <= t.deadline.slice(0, 10)) {
      points += RACE_POINTS.onTime;
      parts.push("No prazo");
    }
    entry(points, parts);
  }

  for (const q of tests) {
    const at = new Date(q.created_at);
    if (!inSeason(at)) continue;
    add(q.user_id, {
      key: `teste:${q.roadmap_item_id}`,
      title: q.title,
      at,
      points: RACE_POINTS.tested,
      parts: ["Testou a atividade"],
    });
  }

  const racers = [...byPerson]
    .map(([id, entries]) => ({
      id,
      points: entries.reduce((sum, e) => sum + e.points, 0),
      rank: 0,
      entries: entries.sort((a, b) => b.at.getTime() - a.at.getTime()),
    }))
    .filter((r) => r.points > 0)
    .sort((a, b) => b.points - a.points || a.id.localeCompare(b.id));
  racers.forEach((r, i) => {
    r.rank = i > 0 && racers[i - 1].points === r.points ? racers[i - 1].rank : i + 1;
  });
  return racers;
}

/** Primeira semana do mês (dias 1 a 7): o pódio do mês que fechou fica em festa. */
export const isPodiumWeek = (now: Date) => now.getDate() <= 7;
