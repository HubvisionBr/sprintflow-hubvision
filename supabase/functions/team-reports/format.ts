/**
 * Partes puras da edge function team-reports: datas no fuso de Brasília, regras dos
 * relatórios (período, quem recebe o crédito, atrasadas, progresso) e o texto.
 * Sem dependência do Deno, para os testes do Vitest importarem direto.
 */

// ------------------------------------------------------------
// Datas no fuso de Brasília (UTC-3, sem horário de verão desde 2019)
// ------------------------------------------------------------

const TZ_OFFSET_MS = -3 * 3600_000;
export const DAY_MS = 86400_000;
export const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

export function local(d: Date) {
  const l = new Date(d.getTime() + TZ_OFFSET_MS);
  return {
    y: l.getUTCFullYear(),
    m: l.getUTCMonth(),
    d: l.getUTCDate(),
    weekday: l.getUTCDay(),
    hour: l.getUTCHours(),
    minute: l.getUTCMinutes(),
  };
}

/** 00:00 do dia local de `d`, como instante UTC. */
export function localMidnight(d: Date) {
  const p = local(d);
  return new Date(Date.UTC(p.y, p.m, p.d) - TZ_OFFSET_MS);
}

/** "2026-11-04" (dia de Brasília) → 00:00 desse dia em Brasília, como instante UTC. */
export function dayStart(isoDate: string) {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) - TZ_OFFSET_MS);
}

const pad = (n: number) => String(n).padStart(2, "0");

export function fmtDate(d: Date) {
  const p = local(d);
  return `${pad(p.d)}/${pad(p.m + 1)}`;
}

export function fmtDateTime(d: Date) {
  const p = local(d);
  return `${fmtDate(d)} ${pad(p.hour)}:${pad(p.minute)}`;
}

export function isoDay(d: Date) {
  const p = local(d);
  return `${p.y}-${pad(p.m + 1)}-${pad(p.d)}`;
}

/** "03/11" ou "30/10 a 01/11": o período [start, end), com `end` exclusivo. */
export function fmtRange(start: Date, end: Date) {
  const last = new Date(Math.max(start.getTime(), end.getTime() - 1));
  const a = fmtDate(start);
  const b = fmtDate(last);
  return a === b ? a : `${a} a ${b}`;
}

function isoWeekKey(d: Date) {
  const p = local(d);
  const date = new Date(Date.UTC(p.y, p.m, p.d));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
  return `${date.getUTCFullYear()}-W${pad(week)}`;
}

/**
 * Diário: os dias inteiros (Brasília) desde o último dia de envio configurado até ontem.
 * Terça cobre segunda 00:00–24:00; segunda (envio de seg a sex) cobre sexta 00:00 até
 * domingo 24:00. Cada relatório começa onde o anterior terminou: sem sobreposição.
 * `end` é exclusivo (00:00 de hoje).
 */
export function dailyPeriod(now: Date, weekdays: number[]) {
  const today = localMidnight(now);
  let start = new Date(today.getTime() - DAY_MS);
  for (let k = 1; k <= 7; k++) {
    const candidate = new Date(today.getTime() - k * DAY_MS);
    if (weekdays.includes(local(candidate).weekday)) {
      start = candidate;
      break;
    }
  }
  return { key: `daily:${isoDay(now)}`, start, end: today };
}

export type PlanningWindow = {
  week_start: string;
  week_end: string;
  status?: string;
  sprint_id: string | null;
};

/** O planning cujo período [week_start, week_end] contém o dia do envio (qualquer status). */
export function pickPlanningForDay<T extends PlanningWindow>(plannings: T[], now: Date): T | null {
  const today = isoDay(now);
  const hits = plannings.filter((p) => p.week_start.slice(0, 10) <= today && today <= p.week_end.slice(0, 10));
  // Os plannings não se sobrepõem; se vier mais de um, o que começou por último.
  return [...hits].sort((a, b) => b.week_start.localeCompare(a.week_start))[0] ?? null;
}

/**
 * Semanal: segue o planning que cobre o dia do envio (week_start 00:00 até o fim de
 * week_end, ou até agora se ainda não acabou). Sem planning: segunda 00:00 (Brasília)
 * até agora. `end` é exclusivo; `startDay`/`endDay` são os dias (Brasília) do período.
 */
export function weeklyPeriod(now: Date, planning: PlanningWindow | null = null) {
  let start: Date;
  let end = now;
  if (planning) {
    start = dayStart(planning.week_start);
    const after = new Date(dayStart(planning.week_end).getTime() + DAY_MS);
    if (after.getTime() < end.getTime()) end = after;
  } else {
    const sinceMonday = (local(now).weekday + 6) % 7;
    start = new Date(localMidnight(now).getTime() - sinceMonday * DAY_MS);
  }
  const labelEnd = new Date(Math.max(start.getTime(), end.getTime() - 1));
  return {
    key: `weekly:${isoWeekKey(now)}`,
    start,
    end,
    /** Último instante do período, para o rótulo "Semana DD/MM a DD/MM". */
    labelEnd,
    startDay: isoDay(start),
    endDay: isoDay(labelEnd),
    fromPlanning: !!planning,
  };
}

// ------------------------------------------------------------
// Pessoas e crédito
// ------------------------------------------------------------

/** Grupo das tarefas de quem foi desativado ou trocou de conta. */
export const INACTIVE_PERSON = "Sem responsável ativo";

/** Mesma regra de src/lib/accounts.ts: a conta antiga vira "old_<e-mail>". */
export const isRetiredEmail = (email: string | null | undefined) => !!email && /^old_/i.test(email.trim());

export type ReportProfile = {
  id: string;
  email?: string | null;
  display_name?: string | null;
  is_active?: boolean | null;
};

/** Nome da pessoa no relatório, ou null quando a conta está desativada ou aposentada. */
export function activeProfileLabel(p: ReportProfile | undefined | null): string | null {
  if (!p) return null;
  if (p.is_active === false || isRetiredEmail(p.email)) return null;
  return p.display_name?.trim() || p.email || null;
}

/**
 * Quem recebe o crédito de uma conclusão: o responsável; sem responsável, quem moveu para
 * Concluído; senão quem criou. Quem aprovou no QA nunca recebe o crédito da tarefa dos
 * outros: a aprovação ("Testando" → "Concluído") conta para o responsável ou quem criou.
 */
export function creditUserId(it: {
  assignee_id: string | null;
  user_id: string;
  done_by?: string | null;
  done_from?: string | null;
  qa_approved_by?: string | null;
}): string {
  if (it.assignee_id) return it.assignee_id;
  const approvedByQa = !!it.qa_approved_by && (it.done_from === "testing" || it.done_by === it.qa_approved_by);
  if (!approvedByQa && it.done_by) return it.done_by;
  return it.user_id;
}

/**
 * Atrasada no resumo diário: prazo antes de hoje (dia de Brasília), sem contar concluídas,
 * impedidas (já aparecem como impedidas) nem o backlog sem sprint.
 */
export function isOverdueForReport(
  it: { status: string; sprint_id?: string | null; due_date: string | null },
  now: Date
) {
  if (!it.due_date) return false;
  if (it.status === "done" || it.status === "blocked") return false;
  if (it.status === "backlog" && !it.sprint_id) return false;
  return new Date(it.due_date).getTime() < localMidnight(now).getTime();
}

/** Dias inteiros desde `iso` (null sem data). */
export function daysSince(iso: string | null | undefined, now: Date) {
  if (!iso) return null;
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / DAY_MS));
}

// ------------------------------------------------------------
// Formatação
// ------------------------------------------------------------

const hoursFmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
export const fmtHours = (h: number) => `${hoursFmt.format(h)} h`;

export function personName(email: string | null | undefined) {
  if (!email) return "Sem responsável";
  // Apelido (sem @) aparece do jeito que a pessoa escreveu.
  if (!email.includes("@")) return email.trim() || "Sem responsável";
  const base = email.split("@")[0].replace(/[._-]+/g, " ").trim();
  return base.replace(/\b\p{L}/gu, (c) => c.toUpperCase()) || email;
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// ------------------------------------------------------------
// Texto do resumo diário (WhatsApp, no privado de cada gestor)
// ------------------------------------------------------------

export type DailyTask = {
  title: string;
  project: string;
  person: string;
  hours?: number | null;
  status?: string;
  due_date?: string | null;
  /** Dias sem trocar de status (só Fazendo/Testando, a partir de STALE_AFTER_DAYS). */
  stale_days?: number | null;
  /** Tarefa impedida: há quantos dias e o motivo ("Dependo de outra pessoa"). */
  blocked_days?: number | null;
  blocked_reason?: string | null;
  /** Em "Testando": há quantos dias está na fila do QA (desde qa_entered_at). */
  qa_days?: number | null;
};

/** A partir de quantos dias sem trocar de status uma tarefa em andamento é "parada". */
export const STALE_AFTER_DAYS = 3;

/** Dias desde a última troca de status, só para tarefas em Fazendo/Testando; senão null. */
export function staleDays(status: string, statusChangedAt: string | null | undefined, now = new Date()) {
  if (!statusChangedAt || (status !== "in_progress" && status !== "testing")) return null;
  const days = Math.floor((now.getTime() - new Date(statusChangedAt).getTime()) / 86_400_000);
  return days >= STALE_AFTER_DAYS ? days : null;
}

export type DailyPerson = { name: string; done: number; hours: number; open: number; overdue: number };

/** Quantas tarefas de cada tipo aparecem antes de virar "+N tarefas". */
export const DAILY_LIMITS = { open: 4, overdue: 4, blocked: 4, qa: 6 };

/** Motivos de impedimento (iguais aos de src/lib/impediments.ts). */
export const IMPEDIMENT_LABELS: Record<string, string> = {
  person: "Dependo de outra pessoa",
  task: "Dependo de outra tarefa",
  study: "Preciso estudar ou pesquisar",
  external: "Aguardando cliente ou terceiro",
  technical: "Problema técnico ou de ambiente",
  other: "Outro motivo",
};

const WEEKDAYS_FULL = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

/**
 * Só o TEXTO da mensagem: as horas lidas do banco viram horas e minutos ("45 min", "4h",
 * "7h 30min"), igual ao app, que aponta em minutos. Os números enviados ao n8n
 * (totalHours, people[].hours) continuam em horas, sem mudança.
 */
export const shortTime = (hours: number) => {
  const total = Math.max(0, Math.round(hours * 60));
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}min`;
};

/**
 * Resumo curto para o WhatsApp (*negrito*): visão geral no topo e, por pessoa, quanto
 * concluiu no período e o que está em andamento, impedido ou atrasado agora. As tarefas
 * em "Testando" estão com o QA: vão numa seção à parte ("Aguardando QA"), não como
 * paradas de quem fez. As listas são cortadas em DAILY_LIMITS.
 */
export function formatDailyText(input: {
  now: Date;
  periodStart: Date;
  periodEnd: Date;
  done: DailyTask[];
  /** Em andamento (Fazendo). */
  open: DailyTask[];
  overdue: DailyTask[];
  /** Tarefas na coluna Impedida (só entram no texto; não mudam os números enviados). */
  blocked?: DailyTask[];
  /** Tarefas em "Testando", na fila do QA. */
  awaitingQa?: DailyTask[];
}) {
  const { now, done, open, overdue } = input;
  const blocked = input.blocked ?? [];
  const awaitingQa = input.awaitingQa ?? [];
  const totalHours = done.reduce((s, t) => s + Number(t.hours ?? 0), 0);

  const people = new Map<
    string,
    DailyPerson & { lists: { done: DailyTask[]; open: DailyTask[]; overdue: DailyTask[]; blocked: DailyTask[] } }
  >();
  const row = (name: string) => {
    if (!people.has(name)) {
      people.set(name, { name, done: 0, hours: 0, open: 0, overdue: 0, lists: { done: [], open: [], overdue: [], blocked: [] } });
    }
    return people.get(name)!;
  };
  for (const t of done) {
    const r = row(t.person);
    r.done++;
    r.hours += Number(t.hours ?? 0);
    r.lists.done.push(t);
  }
  for (const t of open) {
    const r = row(t.person);
    r.open++;
    r.lists.open.push(t);
  }
  for (const t of overdue) {
    const r = row(t.person);
    r.overdue++;
    r.lists.overdue.push(t);
  }
  for (const t of blocked) row(t.person).lists.blocked.push(t);
  const rows = [...people.values()].sort(
    (a, b) =>
      Number(a.name === INACTIVE_PERSON) - Number(b.name === INACTIVE_PERSON) ||
      b.done - a.done ||
      b.open - a.open ||
      b.overdue - a.overdue ||
      a.name.localeCompare(b.name)
  );

  const lines: string[] = [];
  lines.push(`*RESUMO DIÁRIO · ${fmtDate(now)} (${WEEKDAYS_FULL[local(now).weekday]})*`);
  lines.push(`Concluídas em ${fmtRange(input.periodStart, input.periodEnd)}`);
  lines.push("");
  lines.push("📊 *Visão geral*");
  lines.push(
    `${plural(done.length, "concluída", "concluídas")} · ${open.length} em andamento · ${plural(overdue.length, "atrasada", "atrasadas")}`
  );
  lines.push(`Horas das tarefas concluídas: ${shortTime(totalHours)}`);
  const stale = open.filter((t) => t.stale_days);
  if (stale.length) {
    lines.push(`⏸️ ${plural(stale.length, "parada", "paradas")} há ${STALE_AFTER_DAYS}+ dias sem mudar de status`);
  }
  if (blocked.length) {
    lines.push(`🚫 ${plural(blocked.length, "impedida", "impedidas")}`);
  }
  if (awaitingQa.length) {
    lines.push(`🧪 aguardando QA: ${awaitingQa.length}`);
  }

  const list = (items: DailyTask[], max: number, icon: string, tail: (t: DailyTask) => string = () => "") => {
    for (const t of items.slice(0, max)) {
      const extra = tail(t);
      lines.push(`${icon} ${t.project} — ${t.title}${extra ? ` (${extra})` : ""}`);
    }
    const rest = items.length - max;
    if (rest > 0) lines.push(`${icon} +${plural(rest, "tarefa", "tarefas")}`);
  };

  for (const p of rows) {
    const head = [plural(p.done, "concluída", "concluídas")];
    if (p.done && p.hours) head.push(shortTime(p.hours));
    lines.push("", `*${p.name}* · ${head.join(" · ")}`);
    // Impedidas primeiro: é o que precisa de ajuda para andar.
    list(p.lists.blocked, DAILY_LIMITS.blocked, "🚫", (t) => {
      const since = t.blocked_days ? `impedida há ${plural(t.blocked_days, "dia", "dias")}` : "impedida hoje";
      return t.blocked_reason ? `${since}: ${t.blocked_reason}` : since;
    });
    // Paradas primeiro, para não sumirem no "+N tarefas".
    const openSorted = [...p.lists.open].sort((a, b) => (b.stale_days ?? 0) - (a.stale_days ?? 0));
    for (const t of openSorted.slice(0, DAILY_LIMITS.open)) {
      lines.push(
        t.stale_days
          ? `⏸️ ${t.project} — ${t.title} (parada há ${t.stale_days} dias)`
          : `🔄 ${t.project} — ${t.title}`
      );
    }
    if (openSorted.length > DAILY_LIMITS.open) {
      lines.push(`🔄 +${plural(openSorted.length - DAILY_LIMITS.open, "tarefa", "tarefas")}`);
    }
    list(p.lists.overdue, DAILY_LIMITS.overdue, "⚠️", (t) =>
      t.due_date ? `venceu ${fmtDate(new Date(t.due_date))}` : ""
    );
  }

  if (awaitingQa.length) {
    // As mais antigas na fila primeiro.
    const qa = [...awaitingQa].sort((a, b) => (b.qa_days ?? 0) - (a.qa_days ?? 0));
    lines.push("", `*Aguardando QA* · ${awaitingQa.length}`);
    list(qa, DAILY_LIMITS.qa, "🧪", (t) => {
      const age =
        t.qa_days == null ? "" : t.qa_days === 0 ? "entrou hoje" : `há ${plural(t.qa_days, "dia", "dias")}`;
      return [t.person, age].filter(Boolean).join(", ");
    });
  }

  if (!rows.length && !awaitingQa.length) lines.push("", "Nenhuma movimentação no período.");

  return {
    text: lines.join("\n"),
    totalHours,
    people: rows.map(({ lists: _lists, ...p }) => ({ ...p, hours: Math.round(p.hours * 10) / 10 })),
  };
}

// ------------------------------------------------------------
// Relatório semanal: progresso da sprint de cada projeto
// ------------------------------------------------------------

export type ProgressSprint = {
  id: string;
  start_date: string;
  end_date: string;
  status: string;
  finished_at?: string | null;
};

/**
 * Sprint que vale para o projeto no período do relatório:
 *   1. a sprint do planning que cobre o período, se o projeto participa dela;
 *   2. senão, uma sprint do projeto (qualquer status) cujas datas cruzam o período,
 *      nunca uma que começa depois do fim do período. Entre várias, a que cobre o último
 *      dia do período; depois, a que começou por último.
 * Sem nenhuma: null (o projeto fica fora do %).
 */
export function pickWindowSprint<T extends ProgressSprint>(
  sprints: T[],
  window: { startDay: string; endDay: string },
  planningSprintId: string | null = null
): T | null {
  if (planningSprintId) {
    const fromPlanning = sprints.find((s) => s.id === planningSprintId);
    if (fromPlanning) return fromPlanning;
  }
  const overlapping = sprints.filter(
    (s) => s.start_date.slice(0, 10) <= window.endDay && s.end_date.slice(0, 10) >= window.startDay
  );
  const coversEnd = (s: T) => (s.start_date.slice(0, 10) <= window.endDay && window.endDay <= s.end_date.slice(0, 10) ? 1 : 0);
  return (
    [...overlapping].sort((a, b) => coversEnd(b) - coversEnd(a) || b.start_date.localeCompare(a.start_date))[0] ?? null
  );
}

/**
 * Momento em que a foto da sprint vale: o fim do período ou, se a sprint foi encerrada
 * antes disso (ex.: planning da semana seguinte finalizado na sexta), o encerramento.
 * null = agora (usa o status atual das tarefas).
 */
export function sprintAsOf(sprint: Pick<ProgressSprint, "finished_at">, periodEnd: Date, now: Date): Date | null {
  let t = periodEnd.getTime();
  if (sprint.finished_at) t = Math.min(t, new Date(sprint.finished_at).getTime());
  return t >= now.getTime() ? null : new Date(t);
}

export type StatusEvent = { at: string; to: string };

/**
 * Valor de um campo (status ou sprint) no instante `asOf`, voltando a partir do valor
 * atual: se houve mudança desde `asOf`, vale o "de" da primeira delas. `events` são as
 * mudanças da tarefa, em ordem crescente. Um "de" null na criação = a tarefa nem existia.
 */
export function valueAt<T>(current: T, events: { at: string; from: T }[] | undefined, asOf: Date): T {
  const first = (events ?? []).find((e) => new Date(e.at).getTime() >= asOf.getTime());
  return first ? first.from : current;
}

/**
 * % igual ao do app (src/lib/qa.ts): Concluído vale 1 e Testando vale 0,5. 100% só com
 * tudo concluído e 0% só sem nada andando (99,6% vira 99%, não 100%).
 */
export function pctWithTesting(done: number, testing: number, total: number) {
  if (!total) return 0;
  if (done >= total) return 100;
  const value = done + 0.5 * testing;
  if (!value) return 0;
  return Math.min(99, Math.max(1, Math.round((value / total) * 100)));
}

export function progressFromStatuses(statuses: string[]) {
  const total = statuses.length;
  const done = statuses.filter((s) => s === "done").length;
  const testing = statuses.filter((s) => s === "testing").length;
  return { total, done, testing, pct: pctWithTesting(done, testing, total) };
}

/**
 * Movimentação no período, a partir das trocas de status dentro dele (ordem crescente):
 *   entregas         → tarefas que chegaram em Concluído e terminaram o período lá;
 *   enviadas a teste → tarefas que entraram em Testando.
 */
export function weekMovement(events: (StatusEvent & { item_id: string })[]) {
  const last = new Map<string, string>();
  const sentToTest = new Set<string>();
  const reachedDone = new Set<string>();
  for (const e of events) {
    last.set(e.item_id, e.to);
    if (e.to === "testing") sentToTest.add(e.item_id);
    if (e.to === "done") reachedDone.add(e.item_id);
  }
  const deliveries = new Set([...reachedDone].filter((id) => last.get(id) === "done"));
  return { deliveries, sentToTest };
}

export type WeeklyItemRow = { id: string; project_id: string; sprint_id: string | null; status: string };
/** Uma mudança de status (roadmap_item_activity) ou de sprint (task_events), com de → para. */
export type ChangeEvent = { item_id: string; at: string; from: string | null; to: string | null };

export type WeeklyProgressRow = WeeklyProject & {
  sentToTest: number;
  done: number;
  testing: number;
  total: number;
  sprint_id: string;
};

const groupBy = <T, K>(list: T[], key: (t: T) => K) => {
  const map = new Map<K, T[]>();
  for (const t of list) {
    const k = key(t);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(t);
  }
  return map;
};

/**
 * Progresso de cada projeto marcado no semanal:
 *   * escopo = as tarefas do projeto que estavam na sprint escolhida (pickWindowSprint)
 *     no momento da foto (sprintAsOf); a sprint encerrada antes do envio volta a ter as
 *     pendências que foram levadas para a semana seguinte ou para o backlog;
 *   * % com Testando valendo metade, pelo status de cada tarefa nesse momento;
 *   * entregas = tarefas do projeto (de qualquer sprint) que chegaram em Concluído no
 *     período; enviadas para teste = as que entraram em Testando.
 * Projetos sem sprint no período ficam fora do % e voltam só pelo nome (withoutSprint).
 * `statusEvents`/`sprintEvents` em ordem crescente, desde antes de qualquer foto e do
 * começo do período.
 */
export function buildWeeklyProgress(input: {
  projects: { id: string; name: string }[];
  items: WeeklyItemRow[];
  sprintsByProject: Map<string, ProgressSprint[]>;
  planningSprintId: string | null;
  period: { start: Date; end: Date; startDay: string; endDay: string };
  now: Date;
  statusEvents: ChangeEvent[];
  sprintEvents: ChangeEvent[];
}) {
  const { period, now } = input;
  const itemsByProject = groupBy(input.items, (i) => i.project_id);
  const statusByItem = groupBy(input.statusEvents, (e) => e.item_id);
  const sprintByItem = groupBy(input.sprintEvents, (e) => e.item_id);

  const rows: WeeklyProgressRow[] = [];
  const withoutSprint: string[] = [];
  for (const p of input.projects) {
    const items = itemsByProject.get(p.id) ?? [];
    const sprint = pickWindowSprint(input.sprintsByProject.get(p.id) ?? [], period, input.planningSprintId);
    if (!sprint) {
      withoutSprint.push(p.name);
      continue;
    }
    const asOf = sprintAsOf(sprint, period.end, now);
    const statuses: string[] = [];
    for (const it of items) {
      const sprintId = asOf ? valueAt(it.sprint_id, sprintByItem.get(it.id), asOf) : it.sprint_id;
      if (sprintId !== sprint.id) continue;
      const status = asOf ? valueAt<string | null>(it.status, statusByItem.get(it.id), asOf) : it.status;
      if (status) statuses.push(status);
    }
    const progress = progressFromStatuses(statuses);
    // Sprint sem nenhuma tarefa do projeto: nada para mostrar.
    if (!progress.total) continue;

    const ids = new Set(items.map((i) => i.id));
    const inWindow = input.statusEvents.filter((e) => {
      const t = new Date(e.at).getTime();
      return ids.has(e.item_id) && e.to && t >= period.start.getTime() && t < period.end.getTime();
    });
    const moved = weekMovement(inWindow.map((e) => ({ item_id: e.item_id, at: e.at, to: e.to! })));
    rows.push({
      name: p.name,
      sprint_id: sprint.id,
      ...progress,
      deliveries: moved.deliveries.size,
      sentToTest: moved.sentToTest.size,
    });
  }
  return { projects: rows, withoutSprint };
}

/** 62 → "▓▓▓▓▓▓░░░░": 10 blocos, cada um vale 10%; um bloco só enche quando completa. */
export function progressBar(pct: number) {
  const filled = Math.max(0, Math.min(10, Math.floor(pct / 10)));
  return "▓".repeat(filled) + "░".repeat(10 - filled);
}

export type WeeklyProject = { name: string; pct: number; deliveries: number; sentToTest?: number };

/**
 * Texto do semanal para o grupo geral: o progresso da sprint de cada projeto e quantas
 * entregas houve na semana. Projetos sem sprint no período só aparecem pelo nome.
 */
export function formatWeeklyText(input: {
  periodStart: Date;
  periodEnd: Date;
  projects: WeeklyProject[];
  withoutSprint?: string[];
}) {
  const lines: string[] = [];
  lines.push(`*Time Inovação · Semana ${fmtDate(input.periodStart)} a ${fmtDate(input.periodEnd)}*`);
  const rows = [...input.projects].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const without = input.withoutSprint ?? [];
  if (!rows.length && !without.length) {
    lines.push("", "Nenhum projeto marcado para o relatório semanal.");
  }
  for (const p of rows) {
    const extra = p.deliveries > 0 ? ` · ${plural(p.deliveries, "entrega", "entregas")} na semana` : "";
    lines.push("", `*${p.name}*`, `${progressBar(p.pct)} ${p.pct}%${extra}`);
  }
  if (without.length) {
    lines.push("", `Sem sprint na semana: ${[...without].sort((a, b) => a.localeCompare(b, "pt-BR")).join(", ")}`);
  }
  return lines.join("\n");
}

/** "weekly:2026-W45" → 45 */
export function weekNumberFromKey(key: string): number | null {
  const m = /W(\d{1,2})$/.exec(key);
  return m ? Number(m[1]) : null;
}

/** "3 entregas na semana, 2 enviadas para teste" (vazio sem movimento). */
export function movementSummary(deliveries: number, sentToTest: number) {
  const parts: string[] = [];
  if (deliveries) parts.push(`${plural(deliveries, "entrega", "entregas")} na semana`);
  if (sentToTest) parts.push(`${sentToTest} ${sentToTest === 1 ? "enviada" : "enviadas"} para teste`);
  return parts.join(", ");
}

/** Legenda curta que vai junto com o PDF no grupo. */
export function formatWeeklyCaption(input: {
  periodStart: Date;
  periodEnd: Date;
  weekNumber: number | null;
  projects: { pct: number; deliveries: number; sentToTest?: number }[];
}) {
  const week = input.weekNumber ? `Semana ${input.weekNumber} · ` : "";
  const lines = [
    "*Time Inovação · Acompanhamento semanal*",
    `${week}${fmtDate(input.periodStart)} a ${fmtDate(input.periodEnd)}`,
    "",
  ];
  const n = input.projects.length;
  if (!n) {
    lines.push("Nenhum projeto com sprint na semana.");
  } else {
    const avg = Math.round(input.projects.reduce((s, p) => s + p.pct, 0) / n);
    const moved = movementSummary(
      input.projects.reduce((s, p) => s + p.deliveries, 0),
      input.projects.reduce((s, p) => s + (p.sentToTest ?? 0), 0)
    );
    lines.push(
      `Progresso médio de ${avg}% em ${n} ${n === 1 ? "projeto" : "projetos"}` + (moved ? `; ${moved}.` : "."),
      "O detalhe de cada projeto está no PDF."
    );
  }
  return lines.join("\n");
}

/**
 * Nome do arquivo no WhatsApp: a semana do envio, para o grupo achar fácil depois.
 * "Time Inovação - Semana 45 - 02-11 a 06-11.pdf" (sem "/", que não pode em nome de arquivo).
 */
export function weeklyPdfFileName(periodStart: Date, periodEnd: Date, weekNumber: number | null) {
  const d = (x: Date) => fmtDate(x).replace("/", "-");
  const week = weekNumber ? `Semana ${weekNumber} - ` : "Semana ";
  return `Time Inovação - ${week}${d(periodStart)} a ${d(periodEnd)}.pdf`;
}

// ------------------------------------------------------------
// Destinos do WhatsApp
// ------------------------------------------------------------

/**
 * Normaliza um destino de WhatsApp: JID (algo@g.us / algo@s.whatsapp.net) passa como está;
 * telefone vira só dígitos, com 55 na frente quando veio só DDD + número.
 * Devolve null quando não parece um número válido.
 */
export function normalizeWhatsapp(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  if (v.includes("@")) return /^[^\s@]+@[^\s@]+$/.test(v) ? v : null;
  let digits = v.replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  return digits.length >= 12 && digits.length <= 15 ? digits : null;
}

// ------------------------------------------------------------
// Paginação (o PostgREST devolve no máximo 1000 linhas por chamada)
// ------------------------------------------------------------

export const PAGE_SIZE = 1000;

/**
 * Busca todas as páginas. `page(from, to)` monta a consulta com .range(from, to) e uma
 * ordem estável (ex.: por id), senão as páginas podem repetir ou pular linhas.
 */
export async function fetchAllPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  pageSize = PAGE_SIZE
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) throw error;
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < pageSize) return all;
  }
}
