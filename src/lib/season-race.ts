import type { TrophyCompletion, TrophyTask } from "@/lib/sprint-trophies";

/** Quanto vale cada coisa na corrida do mês. Quem desenvolve e quem testa disputam em pé de igualdade. */
export const RACE_POINTS = {
  delivery: { easy: 10, medium: 20, hard: 40 },
  /** Atividade testada, aprovando ou reprovando: o resultado não muda os pontos. */
  tested: { easy: 15, medium: 20, hard: 30 },
  /** Registrada já concluída (pela IA ou depois de feita). */
  logged: { easy: 5, medium: 10, hard: 20 },
  /** Aprovada no teste sem nenhuma reprovação. */
  firstTry: 10,
  /** Entregue até o prazo da tarefa ou, sem ele, até o fim da sprint. */
  onTime: 5,
  /** Testada até o dia útil seguinte ao que entrou em teste. */
  quickTest: 5,
} as const;

/** O mesmo teto para todo mundo: ninguém dispara na frente num dia só. */
export const DAILY_CAP = 80;

/** Registradas já prontas: só as primeiras do dia pontuam. */
export const LOGGED_PER_DAY = 4;

/** Entre criar e concluir em menos que isso, a tarefa só foi registrada, não passou pelo quadro. */
const LOGGED_MS = 2 * 60_000;

export type QaTest = {
  roadmap_item_id: string;
  title: string;
  user_id: string;
  created_at: string;
  // Só vêm depois da migration 20270105000000.
  difficulty_level?: string | null;
  /** Quando a atividade entrou em teste, da última vez antes deste resultado. */
  entered_at?: string | null;
  project_id?: string | null;
};

export type ScoreEntry = {
  key: string;
  title: string;
  at: Date;
  points: number;
  /** De onde vieram os pontos: "Média", "Aprovada de primeira". */
  parts: string[];
};

export type Racer = { id: string; points: number; rank: number; entries: ScoreEntry[] };

const spDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Dia de Brasília, "2026-12-15": os limites e o prazo são os mesmos para todo mundo. */
export const dayOf = (d: Date) => spDay.format(d);

const LEVELS: Record<string, string> = { easy: "Fácil", medium: "Média", hard: "Difícil" };
/** Sem dificuldade informada, vale como fácil. */
const levelOf = (d: string | null | undefined) => {
  const key = d === "medium" || d === "hard" ? d : "easy";
  return { key, label: d && LEVELS[d] ? LEVELS[d] : "Sem dificuldade" } as const;
};

/** Data da conclusão: a do histórico; sem ele, a gravada na tarefa. */
export function latestCompletions(completions: TrophyCompletion[]) {
  const last = new Map<string, TrophyCompletion>();
  for (const c of completions) {
    const cur = last.get(c.roadmap_item_id);
    if (!cur || new Date(c.created_at) > new Date(cur.created_at)) last.set(c.roadmap_item_id, c);
  }
  return last;
}

/** Sem registro de conclusão, ela já nasceu concluída (a data pode ser só a da última edição). */
export const wasLogged = (t: TrophyTask, completion: TrophyCompletion | undefined, at: Date) =>
  !completion || at.getTime() - new Date(t.created_at).getTime() < LOGGED_MS;

/** No prazo: até o fim do dia (de Brasília) combinado. */
export const metDeadline = (t: TrophyTask, at: Date) => !!t.deadline && dayOf(at) <= t.deadline.slice(0, 10);

/** Aprovada no teste por outra pessoa; `first` quando nunca voltou. */
export const approval = (t: TrophyTask, owner: string) =>
  t.qa_approved_at && t.qa_approved_by !== owner ? { first: !t.qa_reject_count } : null;

/** Testou até o dia útil seguinte ao que a atividade entrou em teste. */
export function testedQuickly(q: QaTest) {
  if (!q.entered_at) return false;
  // Meio-dia em UTC: só o dia importa, sem risco de mudar de data pelo fuso.
  const limit = new Date(`${dayOf(new Date(q.entered_at))}T12:00:00Z`);
  do limit.setUTCDate(limit.getUTCDate() + 1);
  while (limit.getUTCDay() === 0 || limit.getUTCDay() === 6);
  return dayOf(new Date(q.created_at)) <= limit.toISOString().slice(0, 10);
}

/** Pontos de cada pessoa entre `from` e `to`, do primeiro ao último; empate divide a posição. */
export function scoreSeason(
  tasks: TrophyTask[],
  completions: TrophyCompletion[],
  tests: QaTest[],
  from: Date,
  to: Date,
): Racer[] {
  const last = latestCompletions(completions);
  const inSeason = (d: Date) => d >= from && d < to;

  // Primeiro tudo que cada um fez, em ordem; os limites do dia vêm depois.
  const all: (ScoreEntry & { owner: string; logged?: boolean })[] = [];
  for (const t of tasks) {
    if (t.status !== "done") continue;
    const completion = last.get(t.id);
    const at = new Date(completion?.created_at ?? t.completed_at ?? t.updated_at);
    if (!inSeason(at)) continue;
    const owner = t.assignee_id ?? completion?.user_id ?? t.user_id;
    const level = levelOf(t.difficulty_level);
    const entry = { owner, key: t.id, title: t.title, at };
    if (wasLogged(t, completion, at)) {
      all.push({
        ...entry,
        logged: true,
        points: RACE_POINTS.logged[level.key],
        parts: ["Registrada já pronta", level.label],
      });
      continue;
    }
    let points: number = RACE_POINTS.delivery[level.key];
    const parts = [level.label];
    if (approval(t, owner)?.first) {
      points += RACE_POINTS.firstTry;
      parts.push("Aprovada de primeira");
    }
    if (metDeadline(t, at)) {
      points += RACE_POINTS.onTime;
      parts.push("No prazo");
    }
    all.push({ ...entry, points, parts });
  }
  for (const q of tests) {
    const at = new Date(q.created_at);
    if (!inSeason(at)) continue;
    const level = levelOf(q.difficulty_level);
    const quick = testedQuickly(q);
    all.push({
      owner: q.user_id,
      key: `teste:${q.roadmap_item_id}`,
      title: q.title,
      at,
      points: RACE_POINTS.tested[level.key] + (quick ? RACE_POINTS.quickTest : 0),
      parts: ["Testou", level.label, ...(quick ? ["Teste rápido"] : [])],
    });
  }
  all.sort((a, b) => a.at.getTime() - b.at.getTime() || a.key.localeCompare(b.key));

  const byPerson = new Map<string, ScoreEntry[]>();
  const spent = new Map<string, { points: number; logged: number }>();
  for (const { owner, logged, ...entry } of all) {
    const key = `${owner}:${dayOf(entry.at)}`;
    const day = spent.get(key) ?? { points: 0, logged: 0 };
    spent.set(key, day);
    if (logged && ++day.logged > LOGGED_PER_DAY) {
      entry.points = 0;
      entry.parts.push(`só ${LOGGED_PER_DAY} já prontas por dia`);
    } else if (day.points + entry.points > DAILY_CAP) {
      entry.points = DAILY_CAP - day.points;
      entry.parts.push(`limite de ${DAILY_CAP} por dia`);
    }
    day.points += entry.points;
    byPerson.set(owner, [...(byPerson.get(owner) ?? []), entry]);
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
