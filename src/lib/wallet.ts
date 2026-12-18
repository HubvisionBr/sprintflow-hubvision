import { approval, dayOf, metDeadline, testedQuickly, wasLogged, latestCompletions, type QaTest, type Racer } from "@/lib/season-race";
import type { SeasonTitle } from "@/lib/season-titles";
import type { TrophyCompletion, TrophyTask } from "@/lib/sprint-trophies";

/**
 * Moedas da Corrida. No fechamento de cada mês, cada pessoa recebe uma nota em três partes,
 * medidas em porcentagem do que ela tinha (não em quantidade): quem tem poucas atividades e faz
 * todas bem ganha o mesmo que quem tem muitas. O volume só conta no bônus do pódio e dos títulos.
 * As moedas não gastas passam para o mês seguinte; os pontos da corrida zeram todo mês.
 */
export const GRADE_MAX = 100;
export const PODIUM_BONUS = [100, 60, 30] as const;
export const TITLE_BONUS = 20;
export const WELCOME_COINS = 40;
/** Com menos itens que isso no mês, a Entrega vale no máximo metade. */
export const MIN_ITEMS = 5;
/** Registradas já prontas: só as primeiras do dia contam, como na corrida. */
const LOGGED_PER_DAY = 4;
/** Primeiro mês que vira moeda: dezembro de 2026 é o saldo de abertura. */
export const FIRST_WALLET_MONTH = "2026-12";

export const RARITIES = {
  comum: { label: "Comum", price: 60, color: "#8a94a6" },
  raro: { label: "Raro", price: 100, color: "#3b82f6" },
  epico: { label: "Épico", price: 150, color: "#a855f7" },
  lendario: { label: "Lendário", price: 220, color: "#f59e0b" },
  mitico: { label: "Mítico", price: 400, color: "#ef4444" },
} as const;
export type Rarity = keyof typeof RARITIES;

/** O que a nota precisa além dos dados da corrida (vem de `wallet_month_extra`). */
export type MonthExtra = {
  /** Atividades com prazo no mês que não foram concluídas dentro dele, por dono. */
  pending: { owner: string; count: number }[];
  /** Dias (de Brasília) em que cada pessoa mexeu em alguma atividade ou usou o relógio. */
  active: { user_id: string; day: string }[];
  /** Quantas atividades entraram em teste no mês: o trabalho do QA. */
  entered_testing: number;
  people: { id: string; is_qa: boolean; created_at: string }[];
};

export type Grade = {
  id: string;
  delivery: number;
  quality: number;
  steady: number;
  bonus: number;
  total: number;
  /** Para mostrar de onde veio cada parte. */
  detail: {
    done: number;
    expected: number;
    qualityHits: number;
    qualityTotal: number;
    activeDays: number;
    workDays: number;
    podium: number | null;
    titles: number;
  };
};

const pct = (hit: number, total: number) => (total > 0 ? hit / total : 0);

/** Dias úteis (seg a sex) de Brasília entre `from` e `to` (sem `to`), em "yyyy-MM-dd". */
export function workDays(from: Date, to: Date) {
  const out: string[] = [];
  const d = new Date(`${dayOf(from)}T12:00:00Z`);
  const end = dayOf(new Date(to.getTime() - 1));
  for (let key = dayOf(d); key <= end; d.setUTCDate(d.getUTCDate() + 1), key = d.toISOString().slice(0, 10)) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) out.push(key);
  }
  return out;
}

/** Primeiro e último dia útil do mês "yyyy-MM": a janela em que a loja da temporada fica aberta. */
export function shopWindow(month: string) {
  const [y, m] = month.split("-").map(Number);
  const days = workDays(new Date(Date.UTC(y, m - 1, 1, 12)), new Date(Date.UTC(y, m, 1, 3)));
  return { first: days[0], last: days[days.length - 1] };
}

/** "yyyy-MM" do mês de Brasília. */
export const monthOf = (d: Date) => dayOf(d).slice(0, 7);

export function gradeMonth(
  data: { tasks: TrophyTask[]; completions: TrophyCompletion[]; tests: QaTest[] },
  extra: MonthExtra,
  from: Date,
  to: Date,
  racers: Racer[],
  titles: SeasonTitle[],
): Grade[] {
  const inMonth = (d: Date) => d >= from && d < to;
  const last = latestCompletions(data.completions);
  type Acc = { done: number; expected: number; hits: number; total: number };
  const acc = new Map<string, Acc>();
  const of = (id: string) => {
    let a = acc.get(id);
    if (!a) acc.set(id, (a = { done: 0, expected: 0, hits: 0, total: 0 }));
    return a;
  };

  // Dias trabalhados: entregas, testes, cartões movidos e relógio.
  const days = new Map<string, Set<string>>();
  const worked = (id: string, day: string) => {
    if (!days.has(id)) days.set(id, new Set());
    days.get(id)!.add(day);
  };
  for (const { user_id, day } of extra.active) worked(user_id, day);

  // Desenvolvimento: o que foi entregue no mês e o que ficou para trás.
  const loggedPerDay = new Map<string, number>();
  const tasks = [...data.tasks].sort((a, b) => (a.completed_at ?? "").localeCompare(b.completed_at ?? ""));
  for (const t of tasks) {
    if (t.status !== "done") continue;
    const completion = last.get(t.id);
    const at = new Date(completion?.created_at ?? t.completed_at ?? t.updated_at);
    if (!inMonth(at)) continue;
    const owner = t.assignee_id ?? completion?.user_id ?? t.user_id;
    worked(owner, dayOf(at));
    if (wasLogged(t, completion, at)) {
      // Registrada já pronta: conta como entregue, até 4 por dia, e não entra na qualidade.
      const key = `${owner}:${dayOf(at)}`;
      const n = (loggedPerDay.get(key) ?? 0) + 1;
      loggedPerDay.set(key, n);
      if (n > LOGGED_PER_DAY) continue;
      const a = of(owner);
      a.done++;
      a.expected++;
      continue;
    }
    const a = of(owner);
    a.done++;
    a.expected++;
    if (t.deadline) {
      a.total++;
      if (metDeadline(t, at)) a.hits++;
    }
    const tested = approval(t, owner);
    if (tested || t.qa_reject_count) {
      a.total++;
      if (tested?.first) a.hits++;
    }
  }
  for (const p of extra.pending) of(p.owner).expected += p.count;

  // Testes: o QA responde pelas atividades que entraram em teste no mês, divididas entre os QAs.
  const qas = extra.people.filter((p) => p.is_qa).map((p) => p.id);
  const share = qas.length ? Math.ceil(extra.entered_testing / qas.length) : 0;
  const testsBy = new Map<string, number>();
  for (const q of data.tests) {
    if (!inMonth(new Date(q.created_at))) continue;
    testsBy.set(q.user_id, (testsBy.get(q.user_id) ?? 0) + 1);
    worked(q.user_id, dayOf(new Date(q.created_at)));
    const a = of(q.user_id);
    a.total++;
    if (testedQuickly(q)) a.hits++;
  }
  for (const id of new Set([...qas, ...testsBy.keys()])) {
    const n = testsBy.get(id) ?? 0;
    const expected = qas.includes(id) ? Math.max(n, share) : n;
    if (!expected) continue;
    const a = of(id);
    a.done += n;
    a.expected += expected;
  }

  const monthDays = workDays(from, to);
  const joined = new Map(extra.people.map((p) => [p.id, p.created_at]));
  const titlesWon = new Map<string, number>();
  for (const t of titles) if (t.winner) titlesWon.set(t.winner.id, (titlesWon.get(t.winner.id) ?? 0) + 1);

  return [...acc]
    .filter(([, a]) => a.expected > 0)
    .map(([id, a]) => {
      let delivery = Math.round(GRADE_MAX * Math.min(1, pct(a.done, a.expected)));
      if (a.expected < MIN_ITEMS) delivery = Math.min(delivery, GRADE_MAX / 2);
      // Sem prazo nem teste para medir, a qualidade acompanha a entrega.
      const quality = a.total ? Math.round(GRADE_MAX * pct(a.hits, a.total)) : delivery;
      // Quem entrou no meio do mês conta só os dias úteis a partir da entrada.
      const start = joined.get(id)?.slice(0, 10) ?? "";
      const available = monthDays.filter((d) => d >= dayOf(new Date(start || 0)));
      const mine = days.get(id) ?? new Set<string>();
      const activeDays = available.filter((d) => mine.has(d)).length;
      const steady = Math.round(GRADE_MAX * Math.min(1, pct(activeDays, available.length)));
      const rank = racers.find((r) => r.id === id)?.rank ?? null;
      const podium = rank && rank <= 3 ? rank : null;
      const won = titlesWon.get(id) ?? 0;
      const bonus = (podium ? PODIUM_BONUS[podium - 1] : 0) + won * TITLE_BONUS;
      return {
        id,
        delivery,
        quality,
        steady,
        bonus,
        total: delivery + quality + steady + bonus,
        detail: {
          done: a.done,
          expected: a.expected,
          qualityHits: a.hits,
          qualityTotal: a.total,
          activeDays,
          workDays: available.length,
          podium,
          titles: won,
        },
      };
    })
    .sort((a, b) => b.total - a.total);
}
