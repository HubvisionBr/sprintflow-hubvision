import {
  Bug,
  CalendarCheck,
  Crosshair,
  Mountain,
  ShieldCheck,
  TrendingUp,
  Trophy,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import {
  approval,
  dayOf,
  latestCompletions,
  metDeadline,
  testedQuickly,
  wasLogged,
  type QaTest,
  type Racer,
} from "@/lib/season-race";
import type { TrophyCompletion, TrophyTask } from "@/lib/sprint-trophies";

/**
 * Títulos do mês. Medem qualidade, constância e variedade, não volume nem horas: quem faz
 * poucas atividades bem-feitas disputa de igual para igual, e quem testa também tem os seus.
 */
export const TITLES_PER_PERSON = 2;

export type BugReport = { id: string; user_id: string; created_at: string };

export type SeasonData = {
  tasks: TrophyTask[];
  completions: TrophyCompletion[];
  tests: QaTest[];
  /** Bugs registrados (quem encontrou). */
  bugs?: BugReport[];
};

export type Standing = {
  id: string;
  value: number;
  /** O número pronto para a tela: "80%", "5 dias". */
  label: string;
  /** Já tem o mínimo para concorrer. */
  eligible: boolean;
};

export type SeasonTitle = {
  id: string;
  title: string;
  icon: LucideIcon;
  /** Como ganhar, em uma frase. */
  how: string;
  /** Mínimo para concorrer. */
  rule: string;
  winner: Standing | null;
  /** Do primeiro ao último, com quem ainda não tem o mínimo no fim. */
  standings: Standing[];
};

type Counter = Map<string, { hit: number; total: number }>;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function seasonTitles(data: SeasonData, from: Date, to: Date, racers: Racer[], before: Racer[]): SeasonTitle[] {
  const last = latestCompletions(data.completions);
  const inSeason = (d: Date) => d >= from && d < to;

  const firstTry: Counter = new Map();
  const onTime: Counter = new Map();
  const hard = new Map<string, number>();
  const quickTests = new Map<string, number>();
  const bugs = new Map<string, Set<string>>();
  const projects = new Map<string, Set<string>>();
  const areas = new Map<string, Set<string>>();

  const count = (m: Counter, id: string, hit: boolean) => {
    const c = m.get(id) ?? { hit: 0, total: 0 };
    m.set(id, { hit: c.hit + Number(hit), total: c.total + 1 });
  };
  const inc = (m: Map<string, number>, id: string) => m.set(id, (m.get(id) ?? 0) + 1);
  const put = (m: Map<string, Set<string>>, id: string, v: string | null | undefined) => {
    if (v) m.set(id, (m.get(id) ?? new Set()).add(v));
  };

  for (const t of data.tasks) {
    if (t.status !== "done") continue;
    const completion = last.get(t.id);
    const at = new Date(completion?.created_at ?? t.completed_at ?? t.updated_at);
    if (!inSeason(at)) continue;
    const owner = t.assignee_id ?? completion?.user_id ?? t.user_id;
    if (t.difficulty_level === "hard") inc(hard, owner);
    if (t.kind === "bug") put(bugs, owner, t.id);
    put(projects, owner, t.project_id);
    put(areas, owner, t.task_type);
    const approved = approval(t, owner);
    if (approved) count(firstTry, owner, approved.first);
    // Registrada já pronta não teve prazo a cumprir.
    if (t.deadline && !wasLogged(t, completion, at)) count(onTime, owner, metDeadline(t, at));
  }
  for (const q of data.tests) {
    if (!inSeason(new Date(q.created_at))) continue;
    put(projects, q.user_id, q.project_id);
    if (testedQuickly(q)) inc(quickTests, q.user_id);
  }
  for (const b of data.bugs ?? []) if (inSeason(new Date(b.created_at))) put(bugs, b.user_id, b.id);

  // Dias em que a pessoa entregou ou testou alguma coisa.
  const activeDays = (r: Racer) => new Set(r.entries.map((e) => dayOf(e.at))).size;
  const pace = (r: Racer) => r.points / Math.max(1, activeDays(r));
  const growth: Standing[] = racers.flatMap((r) => {
    const old = before.find((b) => b.id === r.id);
    if (!old) return [];
    const value = Math.round((pace(r) / pace(old) - 1) * 100);
    const enough = activeDays(r) >= 3 && activeDays(old) >= 3;
    return [{ id: r.id, value, label: `${value > 0 ? "+" : ""}${value}%`, eligible: enough && value > 0 }];
  });

  const racePoints = new Map(racers.map((r) => [r.id, r.points]));
  const rates = (m: Counter, min: number): Standing[] =>
    [...m].map(([id, c]) => {
      const value = Math.round((c.hit / c.total) * 100);
      return { id, value, label: `${value}% de ${c.total}`, eligible: c.total >= min && c.hit > 0 };
    });
  const totals = (m: Iterable<[string, number]>, min: number, label: (n: number) => string): Standing[] =>
    [...m].map(([id, value]) => ({ id, value, label: label(value), eligible: value >= min }));

  const variety = new Map<string, number>();
  for (const id of new Set([...projects.keys(), ...areas.keys()]))
    variety.set(id, (projects.get(id)?.size ?? 0) + (areas.get(id)?.size ?? 0));

  const list: Omit<SeasonTitle, "winner">[] = [
    {
      id: "mira-certeira",
      title: "Mira Certeira",
      icon: Crosshair,
      how: "Maior % de atividades aprovadas de primeira no teste.",
      rule: "Mínimo de 3 atividades aprovadas pelo QA.",
      standings: rates(firstTry, 3),
    },
    {
      id: "palavra-cumprida",
      title: "Palavra Cumprida",
      icon: CalendarCheck,
      how: "Maior % de entregas até o prazo ou o fim da sprint.",
      rule: "Mínimo de 5 entregas com prazo. As registradas já prontas não entram.",
      standings: rates(onTime, 5),
    },
    {
      id: "guardiao-da-qualidade",
      title: "Guardião da Qualidade",
      icon: ShieldCheck,
      how: "Mais atividades testadas até o dia útil seguinte.",
      rule: "Mínimo de 3 testes. Aprovar e reprovar contam igual.",
      standings: totals(quickTests, 3, (n) => plural(n, "teste", "testes")),
    },
    {
      id: "indomavel",
      title: "Indomável",
      icon: Mountain,
      how: "Mais atividades difíceis entregues.",
      rule: "Só contam as marcadas como Difícil.",
      standings: totals(hard, 1, (n) => plural(n, "difícil", "difíceis")),
    },
    {
      id: "caca-bugs",
      title: "Caça-Bugs",
      icon: Bug,
      how: "Mais bugs encontrados ou corrigidos.",
      rule: "Vale o que está registrado como Bug. Encontrar e corrigir o mesmo conta uma vez.",
      standings: totals(
        [...bugs].map(([id, s]): [string, number] => [id, s.size]),
        1,
        (n) => plural(n, "bug", "bugs"),
      ),
    },
    {
      id: "constante",
      title: "Constante",
      icon: Trophy,
      how: "Mais dias com alguma entrega ou teste.",
      rule: "Mínimo de 3 dias no mês.",
      standings: totals(
        racers.map((r): [string, number] => [r.id, activeDays(r)]),
        3,
        (n) => plural(n, "dia", "dias"),
      ),
    },
    {
      id: "multiclasse",
      title: "Multiclasse",
      icon: Wrench,
      how: "Mais projetos e áreas diferentes (tela, banco, servidor, automação).",
      rule: "Mínimo de 3, somando projetos e áreas. Testar também conta o projeto.",
      standings: totals(variety, 3, (n) => `${n} frentes`),
    },
    {
      id: "arrancada",
      title: "Arrancada",
      icon: TrendingUp,
      how: "Quem mais cresceu em relação ao próprio mês anterior.",
      rule: "Compara a média de pontos por dia com entrega. Mínimo de 3 dias em cada mês.",
      standings: growth,
    },
  ];

  // Cada pessoa leva até dois: com o limite cheio, o título passa para quem vem logo atrás.
  const won = new Map<string, number>();
  return list.map((t) => {
    const standings = [...t.standings].sort(
      (a, b) =>
        Number(b.eligible) - Number(a.eligible) ||
        b.value - a.value ||
        (racePoints.get(b.id) ?? 0) - (racePoints.get(a.id) ?? 0) ||
        a.id.localeCompare(b.id),
    );
    const winner = standings.find((s) => s.eligible && (won.get(s.id) ?? 0) < TITLES_PER_PERSON) ?? null;
    if (winner) inc(won, winner.id);
    return { ...t, standings, winner };
  });
}
