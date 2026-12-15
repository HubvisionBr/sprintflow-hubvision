import {
  Crown,
  FlagTriangleRight,
  Layers,
  Moon,
  Mountain,
  PartyPopper,
  Pickaxe,
  Siren,
  Sunrise,
  Swords,
  Timer,
  Unlock,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { formatMinutes, workedMinutes } from "@/lib/work-time";

export type TrophyTask = {
  id: string;
  title: string;
  status: string;
  priority: string;
  difficulty_level: string | null;
  task_type: string | null;
  assignee_id: string | null;
  user_id: string;
  actual_hours: number | null;
  actual_minutes?: number | null;
  depends_on_task_id: string | null;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
  // Só vêm na Corrida da Inovação, para contar os pontos da corrida.
  /** Prazo da tarefa ou, sem ele, o fim da sprint ("2026-12-18"). */
  deadline?: string | null;
  qa_reject_count?: number | null;
  qa_approved_at?: string | null;
  qa_approved_by?: string | null;
};

/** Registro de quando (e por quem) cada tarefa foi movida para "Concluído". */
export type TrophyCompletion = {
  roadmap_item_id: string;
  user_id: string | null;
  created_at: string;
};

export type Trophy = {
  id: string;
  title: string;
  icon: LucideIcon;
  winnerId: string;
  /** Frase curta com o número ou a tarefa que rendeu o troféu. */
  reason: string;
  /** Títulos de placar (tarefas, horas…): quanto o líder fez e quem vem logo atrás. */
  score?: number;
  runnerUp?: { id: string; score: number };
  formatScore?: (n: number) => string;
};

type Done = TrophyTask & { owner: string; doneAt: Date; openMs: number };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const hhmm = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const quote = (t: string) => `“${t.length > 48 ? `${t.slice(0, 47)}…` : t}”`;

const duration = (ms: number) => {
  const min = Math.round(ms / 60000);
  if (min < 60) return plural(min, "minuto", "minutos");
  const h = Math.round(min / 60);
  if (h < 24) return plural(h, "hora", "horas");
  return plural(Math.round(h / 24), "dia", "dias");
};

type Ranking = { id: string; value: number; runnerUp?: { id: string; value: number } };

/** Quem mais pontuou em `score` (só vale se passar de `min`) e quem vem logo atrás. */
function topBy(done: Done[], score: (d: Done) => number, min: number): Ranking | null {
  const totals = new Map<string, number>();
  for (const d of done) totals.set(d.owner, (totals.get(d.owner) ?? 0) + score(d));
  // sort estável: no empate, fica na frente quem apareceu primeiro
  const ranked = Array.from(totals).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const [first, second] = ranked;
  if (!first || first[1] < min) return null;
  return { id: first[0], value: first[1], runnerUp: second && { id: second[0], value: second[1] } };
}


const countOf = (one: string, many: string) => (n: number) => plural(n, one, many);
const minutesOf = (n: number) => formatMinutes(n);

/** Campos de placar de um título ganho por `topBy`. */
const standing = (r: Ranking, formatScore: (n: number) => string) => ({
  winnerId: r.id,
  score: r.value,
  runnerUp: r.runnerUp && { id: r.runnerUp.id, score: r.runnerUp.value },
  formatScore,
});

/** Última vez que cada tarefa foi concluída (se foi e voltou, vale a última). */
function latestCompletions(completions: TrophyCompletion[]) {
  const lastDone = new Map<string, TrophyCompletion>();
  for (const c of completions) {
    const cur = lastDone.get(c.roadmap_item_id);
    if (!cur || new Date(c.created_at) > new Date(cur.created_at)) lastDone.set(c.roadmap_item_id, c);
  }
  return lastDone;
}

/**
 * Troféus da sprint, calculados só a partir do que foi de fato concluído.
 * São títulos, não descrições: cada um só aparece quando o critério faz sentido naquela sprint
 * (ninguém vira "Vigia da Noite" se nada foi fechado de noite).
 */
export function computeTrophies(tasks: TrophyTask[], completions: TrophyCompletion[]): Trophy[] {
  const lastDone = latestCompletions(completions);

  const done: Done[] = tasks
    .filter((t) => t.status === "done")
    .map((t) => {
      const c = lastDone.get(t.id);
      const doneAt = new Date(c?.created_at ?? t.completed_at ?? t.updated_at);
      return {
        ...t,
        // crédito para o responsável; sem responsável, para quem concluiu
        owner: t.assignee_id ?? c?.user_id ?? t.user_id,
        doneAt,
        openMs: doneAt.getTime() - new Date(t.created_at).getTime(),
      };
    });

  if (done.length === 0) return [];
  const trophies: Trophy[] = [];
  const add = (t: Trophy | null | false | undefined) => t && trophies.push(t);

  const most = topBy(done, () => 1, 2);
  add(most && {
    id: "rolo-compressor",
    title: "Imparável",
    icon: Layers,
    ...standing(most, countOf("tarefa", "tarefas")),
    reason: `Concluiu ${plural(most.value, "tarefa", "tarefas")}, mais que qualquer pessoa na sprint.`,
  });

  // Soma em minutos; mínimo de 1 hora para valer o título.
  const hours = topBy(done, (d) => workedMinutes(d) ?? 0, 60);
  add(hours && {
    id: "maratonista",
    title: "Incansável",
    icon: Timer,
    ...standing(hours, minutesOf),
    reason: `${minutesOf(hours.value)} apontados em tarefas concluídas.`,
  });

  const bosses = topBy(done, (d) => (d.priority === "critical" || d.priority === "high" ? 1 : 0), 1);
  add(bosses && {
    id: "caca-chefao",
    title: "Terror dos Chefões",
    icon: Swords,
    ...standing(bosses, countOf("chefão", "chefões")),
    reason: `Derrubou ${plural(bosses.value, "tarefa", "tarefas")} de prioridade alta ou crítica.`,
  });

  const hard = topBy(done, (d) => (d.difficulty_level === "hard" ? 1 : 0), 1);
  add(hard && {
    id: "alpinista",
    title: "Indomável",
    icon: Mountain,
    ...standing(hard, countOf("tarefa difícil", "tarefas difíceis")),
    reason: `Encarou ${plural(hard.value, "tarefa difícil", "tarefas difíceis")}.`,
  });

  // Tarefas das quais outras dependiam.
  const blockers = new Set(tasks.map((t) => t.depends_on_task_id).filter(Boolean) as string[]);
  const unblock = topBy(done, (d) => (blockers.has(d.id) ? 1 : 0), 1);
  add(unblock && {
    id: "desbloqueador",
    title: "Abre-Caminhos",
    icon: Unlock,
    ...standing(unblock, countOf("tarefa", "tarefas")),
    reason: `Concluiu ${plural(unblock.value, "tarefa", "tarefas")} que estavam travando outras.`,
  });

  const typesByOwner = new Map<string, Set<string>>();
  for (const d of done) {
    if (!d.task_type) continue;
    const set = typesByOwner.get(d.owner) ?? new Set<string>();
    set.add(d.task_type);
    typesByOwner.set(d.owner, set);
  }
  let versatile: { id: string; types: string[] } | null = null;
  typesByOwner.forEach((set, id) => {
    if (set.size >= 3 && (!versatile || set.size > versatile.types.length)) {
      versatile = { id, types: Array.from(set) };
    }
  });
  const v = versatile as { id: string; types: string[] } | null;
  add(v && {
    id: "canivete-suico",
    title: "Multiclasse",
    icon: Wrench,
    winnerId: v.id,
    reason: `Entregou em ${v.types.length} frentes diferentes: ${v.types.join(", ")}.`,
  });

  // Tarefas que nasceram já concluídas (ex.: sincronizadas pela automação) não contam
  // para os troféus de tempo, senão toda sprint teria um "Fulminante" de 0 minutos.
  const timed = done.filter((d) => d.openMs >= 2 * 60000);

  const oldest = [...timed].sort((a, b) => b.openMs - a.openMs)[0];
  add(oldest && oldest.openMs >= 7 * 86400000 && {
    id: "arqueologo",
    title: "Necromante",
    icon: Pickaxe,
    winnerId: oldest.owner,
    reason: `Trouxe de volta dos mortos ${quote(oldest.title)}, aberta havia ${duration(oldest.openMs)}.`,
  });

  const fastest = [...timed].sort((a, b) => a.openMs - b.openMs)[0];
  add(fastest && fastest.openMs <= 4 * 3600000 && fastest.id !== oldest?.id && {
    id: "relampago",
    title: "Fulminante",
    icon: Zap,
    winnerId: fastest.owner,
    reason: `Fechou ${quote(fastest.title)} ${duration(fastest.openMs)} depois de criada.`,
  });

  // Horário: noite conta de 22h às 4h59, com a madrugada valendo como "mais tarde".
  const lateness = (d: Date) => (d.getHours() < 5 ? d.getHours() + 24 : d.getHours()) * 60 + d.getMinutes();
  const night = done.filter((d) => d.doneAt.getHours() >= 22 || d.doneAt.getHours() < 5);
  const owl = [...night].sort((a, b) => lateness(b.doneAt) - lateness(a.doneAt))[0];
  add(owl && {
    id: "coruja",
    title: "Vigia da Noite",
    icon: Moon,
    winnerId: owl.owner,
    reason: `Concluiu ${quote(owl.title)} às ${hhmm(owl.doneAt)}.`,
  });

  const dawn = done.filter((d) => d.doneAt.getHours() >= 5 && d.doneAt.getHours() < 8);
  const early = [...dawn].sort((a, b) => lateness(a.doneAt) - lateness(b.doneAt))[0];
  add(early && {
    id: "madrugador",
    title: "Sentinela da Aurora",
    icon: Sunrise,
    winnerId: early.owner,
    reason: `Já tinha fechado ${quote(early.title)} às ${hhmm(early.doneAt)}.`,
  });

  const friday = done
    .filter((d) => d.doneAt.getDay() === 5 && d.doneAt.getHours() >= 17)
    .sort((a, b) => lateness(b.doneAt) - lateness(a.doneAt))[0];
  add(friday && {
    id: "sextou",
    title: "Ícone do Sextou",
    icon: PartyPopper,
    winnerId: friday.owner,
    reason: `Fechou ${quote(friday.title)} numa sexta às ${hhmm(friday.doneAt)}.`,
  });

  const weekend = topBy(done, (d) => (d.doneAt.getDay() === 0 || d.doneAt.getDay() === 6 ? 1 : 0), 1);
  add(weekend && {
    id: "plantonista",
    title: "Alma de Plantão",
    icon: Siren,
    ...standing(weekend, countOf("tarefa", "tarefas")),
    reason: `Concluiu ${plural(weekend.value, "tarefa", "tarefas")} em pleno fim de semana.`,
  });

  const allDone = tasks.length > 0 && tasks.every((t) => t.status === "done");
  const last = [...done].sort((a, b) => b.doneAt.getTime() - a.doneAt.getTime())[0];
  add(last && done.length >= 2 && {
    id: allDone ? "fechou-a-conta" : "ultimo-suspiro",
    title: allDone ? "Chave de Ouro" : "Lenda dos Acréscimos",
    icon: allDone ? Crown : FlagTriangleRight,
    winnerId: last.owner,
    reason: allDone
      ? `Concluiu ${quote(last.title)}, a tarefa que zerou a sprint.`
      : `Concluiu ${quote(last.title)}, a última entrega antes do fechamento.`,
  });

  return trophies;
}

/** Títulos que só fazem sentido com uma sprint encerrada (quem fechou por último). */
export const CLOSING_TROPHIES = new Set(["fechou-a-conta", "ultimo-suspiro"]);

/**
 * Títulos de uma temporada (um mês, por exemplo): todas as entregas do período disputam
 * no mesmo pote, sem separar por sprint ou projeto. Assim uma sprint de uma pessoa só não
 * leva todos os títulos, e quem entregou muito numa sprint antiga continua contando.
 */
export function seasonTrophies(
  tasks: TrophyTask[],
  completions: TrophyCompletion[],
  from: Date,
  to: Date
): { trophies: Trophy[]; deliveries: number } {
  const lastDone = latestCompletions(completions);
  const inSeason = tasks.filter((t) => {
    if (t.status !== "done") return false;
    const at = new Date(lastDone.get(t.id)?.created_at ?? t.completed_at ?? t.updated_at).getTime();
    return at >= from.getTime() && at < to.getTime();
  });
  const ids = new Set(inSeason.map((t) => t.id));
  const trophies = computeTrophies(
    inSeason,
    completions.filter((c) => ids.has(c.roadmap_item_id))
  ).filter((t) => !CLOSING_TROPHIES.has(t.id));
  return { trophies, deliveries: inSeason.length };
}
