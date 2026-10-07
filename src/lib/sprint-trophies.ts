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
  depends_on_task_id: string | null;
  created_at: string;
  updated_at: string;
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

/** Quem mais pontuou em `score`; só vale se passar de `min`. */
function topBy(done: Done[], score: (d: Done) => number, min: number) {
  const totals = new Map<string, number>();
  for (const d of done) totals.set(d.owner, (totals.get(d.owner) ?? 0) + score(d));
  let best: { id: string; value: number } | null = null;
  totals.forEach((value, id) => {
    if (value >= min && (!best || value > best.value)) best = { id, value };
  });
  return best as { id: string; value: number } | null;
}

/**
 * Troféus da sprint, calculados só a partir do que foi de fato concluído.
 * Cada título só aparece quando o critério faz sentido naquela sprint
 * (ninguém ganha "Coruja" se nada foi fechado de noite).
 */
export function computeTrophies(tasks: TrophyTask[], completions: TrophyCompletion[]): Trophy[] {
  // Última vez que cada tarefa foi concluída.
  const lastDone = new Map<string, TrophyCompletion>();
  for (const c of completions) {
    const cur = lastDone.get(c.roadmap_item_id);
    if (!cur || new Date(c.created_at) > new Date(cur.created_at)) lastDone.set(c.roadmap_item_id, c);
  }

  const done: Done[] = tasks
    .filter((t) => t.status === "done")
    .map((t) => {
      const c = lastDone.get(t.id);
      const doneAt = new Date(c?.created_at ?? t.updated_at);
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
    title: "Rolo compressor",
    icon: Layers,
    winnerId: most.id,
    reason: `Concluiu ${plural(most.value, "tarefa", "tarefas")}, mais que qualquer pessoa na sprint.`,
  });

  const hours = topBy(done, (d) => d.actual_hours ?? 0, 1);
  add(hours && {
    id: "maratonista",
    title: "Maratonista",
    icon: Timer,
    winnerId: hours.id,
    // soma de decimais gera restos como 31.849999…; mostra com no máximo uma casa
    reason: `${(Math.round(hours.value * 10) / 10).toLocaleString("pt-BR")}h apontadas em tarefas concluídas.`,
  });

  const bosses = topBy(done, (d) => (d.priority === "critical" || d.priority === "high" ? 1 : 0), 1);
  add(bosses && {
    id: "caca-chefao",
    title: "Caça-chefão",
    icon: Swords,
    winnerId: bosses.id,
    reason: `Derrubou ${plural(bosses.value, "tarefa", "tarefas")} de prioridade alta ou crítica.`,
  });

  const hard = topBy(done, (d) => (d.difficulty_level === "hard" ? 1 : 0), 1);
  add(hard && {
    id: "alpinista",
    title: "Alpinista",
    icon: Mountain,
    winnerId: hard.id,
    reason: `Encarou ${plural(hard.value, "tarefa difícil", "tarefas difíceis")}.`,
  });

  // Tarefas das quais outras dependiam.
  const blockers = new Set(tasks.map((t) => t.depends_on_task_id).filter(Boolean) as string[]);
  const unblock = topBy(done, (d) => (blockers.has(d.id) ? 1 : 0), 1);
  add(unblock && {
    id: "desbloqueador",
    title: "Desbloqueador",
    icon: Unlock,
    winnerId: unblock.id,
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
    title: "Canivete suíço",
    icon: Wrench,
    winnerId: v.id,
    reason: `Entregou em ${v.types.length} frentes diferentes: ${v.types.join(", ")}.`,
  });

  // Tarefas que nasceram já concluídas (ex.: sincronizadas pela automação) não contam
  // para os troféus de tempo, senão toda sprint teria um "Relâmpago" de 0 minutos.
  const timed = done.filter((d) => d.openMs >= 2 * 60000);

  const oldest = [...timed].sort((a, b) => b.openMs - a.openMs)[0];
  add(oldest && oldest.openMs >= 7 * 86400000 && {
    id: "arqueologo",
    title: "Arqueólogo",
    icon: Pickaxe,
    winnerId: oldest.owner,
    reason: `Desenterrou ${quote(oldest.title)}, aberta havia ${duration(oldest.openMs)}.`,
  });

  const fastest = [...timed].sort((a, b) => a.openMs - b.openMs)[0];
  add(fastest && fastest.openMs <= 4 * 3600000 && fastest.id !== oldest?.id && {
    id: "relampago",
    title: "Relâmpago",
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
    title: "Coruja",
    icon: Moon,
    winnerId: owl.owner,
    reason: `Concluiu ${quote(owl.title)} às ${hhmm(owl.doneAt)}.`,
  });

  const dawn = done.filter((d) => d.doneAt.getHours() >= 5 && d.doneAt.getHours() < 8);
  const early = [...dawn].sort((a, b) => lateness(a.doneAt) - lateness(b.doneAt))[0];
  add(early && {
    id: "madrugador",
    title: "Madrugador",
    icon: Sunrise,
    winnerId: early.owner,
    reason: `Já tinha fechado ${quote(early.title)} às ${hhmm(early.doneAt)}.`,
  });

  const friday = done
    .filter((d) => d.doneAt.getDay() === 5 && d.doneAt.getHours() >= 17)
    .sort((a, b) => lateness(b.doneAt) - lateness(a.doneAt))[0];
  add(friday && {
    id: "sextou",
    title: "Sextou, mas entregou",
    icon: PartyPopper,
    winnerId: friday.owner,
    reason: `Fechou ${quote(friday.title)} numa sexta às ${hhmm(friday.doneAt)}.`,
  });

  const weekend = topBy(done, (d) => (d.doneAt.getDay() === 0 || d.doneAt.getDay() === 6 ? 1 : 0), 1);
  add(weekend && {
    id: "plantonista",
    title: "Plantonista",
    icon: Siren,
    winnerId: weekend.id,
    reason: `Concluiu ${plural(weekend.value, "tarefa", "tarefas")} em pleno fim de semana.`,
  });

  const allDone = tasks.length > 0 && tasks.every((t) => t.status === "done");
  const last = [...done].sort((a, b) => b.doneAt.getTime() - a.doneAt.getTime())[0];
  add(last && done.length >= 2 && {
    id: allDone ? "fechou-a-conta" : "ultimo-suspiro",
    title: allDone ? "Fechou a conta" : "Último suspiro",
    icon: allDone ? Crown : FlagTriangleRight,
    winnerId: last.owner,
    reason: allDone
      ? `Concluiu ${quote(last.title)}, a tarefa que zerou a sprint.`
      : `Concluiu ${quote(last.title)}, a última entrega antes do fechamento.`,
  });

  return trophies;
}
