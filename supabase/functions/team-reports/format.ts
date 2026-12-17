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

const pad = (n: number) => String(n).padStart(2, "0");

export function fmtDate(d: Date) {
  const p = local(d);
  return `${pad(p.d)}/${pad(p.m + 1)}`;
}

export function fmtDateTime(d: Date) {
  const p = local(d);
  return `${fmtDate(d)} ${pad(p.hour)}:${pad(p.minute)}`;
}

/** "18h" ou "15h20". */
export function fmtClock(d: Date) {
  const p = local(d);
  return `${pad(p.hour)}h${p.minute ? pad(p.minute) : ""}`;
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

/** Expediente que o resumo diário conta, no horário de Brasília. */
export const DAY_START_HOUR = 6;
export const DAY_END_HOUR = 18;
const HOUR_MS = 3600_000;

/**
 * Resumo diário da equipe: só o que foi concluído das 06h às 18h do próprio dia; no dia
 * seguinte a conta recomeça do zero. Antes das 18h (prévia ou envio manual) vai até agora.
 * De madrugada, antes das 06h, ainda vale o dia anterior.
 *
 * `outsideStart`–`start`: o que ficou fora do expediente desde o resumo anterior (noite, fim
 * de semana). Aparece numa linha à parte, sem somar, para nenhuma entrega sumir.
 */
export function dailyWindow(now: Date, weekdays: number[]) {
  let day = localMidnight(now);
  if (local(now).hour < DAY_START_HOUR) day = new Date(day.getTime() - DAY_MS);
  const start = new Date(day.getTime() + DAY_START_HOUR * HOUR_MS);
  const close = day.getTime() + DAY_END_HOUR * HOUR_MS;
  let previous = day.getTime() - DAY_MS;
  for (let k = 1; k <= 7; k++) {
    const candidate = day.getTime() - k * DAY_MS;
    if (weekdays.includes(local(new Date(candidate)).weekday)) {
      previous = candidate;
      break;
    }
  }
  return {
    key: `daily:${isoDay(day)}`,
    start,
    end: new Date(Math.min(close, now.getTime())),
    /** Já passou das 18h: a conta do dia está fechada. */
    closed: now.getTime() >= close,
    outsideStart: new Date(previous + DAY_END_HOUR * HOUR_MS),
  };
}

/**
 * Resumo do dono do projeto: os dias inteiros (Brasília) desde o último dia de envio configurado até ontem.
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

/** Até quantas horas depois do fechamento a prévia ainda mostra a semana que fechou. */
const WEEK_GRACE_MS = 60 * HOUR_MS;

/**
 * Semanal: de um fechamento ao outro (sexta 18h a sexta 18h, pelo dia e horário do disparo),
 * para nenhuma entrega ficar entre duas semanas. No envio, e até a madrugada de segunda,
 * mostra a semana que acabou de fechar; depois disso, a semana atual até agora.
 * Com mais de um dia marcado, vale o último da semana (domingo é o último).
 */
export function weeklyWindow(now: Date, weekdays: number[], sendHour: number) {
  const fromMonday = (d: number) => (d + 6) % 7;
  const closing = weekdays.length ? Math.max(...weekdays.map(fromMonday)) : 4;
  const today = localMidnight(now).getTime();
  const daysBack = (fromMonday(local(now).weekday) - closing + 7) % 7;
  let cut = today - daysBack * DAY_MS + sendHour * HOUR_MS;
  if (cut > now.getTime()) cut -= 7 * DAY_MS;

  const closed = now.getTime() - cut < WEEK_GRACE_MS;
  const start = new Date(closed ? cut - 7 * DAY_MS : cut);
  const end = closed ? new Date(cut) : now;
  const last = new Date(end.getTime() - 1);
  // No rótulo, a semana de trabalho: da segunda até o último dia do período.
  const monday = new Date(localMidnight(last).getTime() - fromMonday(local(last).weekday) * DAY_MS);
  return {
    key: `weekly:${isoWeekKey(last)}`,
    start,
    end,
    closed,
    labelStart: monday.getTime() > start.getTime() ? monday : start,
    labelEnd: last,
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

/** Há quanto tempo: "agora", "45 min", "3 h", "1 dia", "29 dias" (igual à tela Teste). */
export function elapsed(iso: string, now: Date) {
  const min = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (min < 1) return "agora";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} h` : plural(Math.floor(h / 24), "dia", "dias");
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

/** Título em uma linha só, sem espaços sobrando. */
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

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
  /** Só nas "a confirmar": sprint vencida ou parada há STALE_AFTER_DAYS dias ou mais. */
  confirm?: "expired" | "stale";
  /** Tarefa impedida: há quantos dias e o motivo ("Dependo de outra pessoa"). */
  blocked_days?: number | null;
  blocked_reason?: string | null;
  /** Em "Testando": desde quando está em teste (qa_entered_at). */
  qa_since?: string | null;
};

/** A partir de quantos dias sem trocar de status uma tarefa em andamento é "parada". */
export const STALE_AFTER_DAYS = 3;

/** Dias desde a última troca de status, só para tarefas em Fazendo/Testando; senão null. */
export function staleDays(status: string, statusChangedAt: string | null | undefined, now = new Date()) {
  if (!statusChangedAt || (status !== "in_progress" && status !== "testing")) return null;
  const days = Math.floor((now.getTime() - new Date(statusChangedAt).getTime()) / 86_400_000);
  return days >= STALE_AFTER_DAYS ? days : null;
}

/** Projeto no ar: sem status conta como ativo; concluído e suspenso saem do resumo diário. */
export const isActiveProject = (p: { status?: string | null } | undefined | null) => (p?.status ?? "active") === "active";

/**
 * Está em Fazendo, mas pode não estar mais sendo feita: a sprint já venceu ("expired") ou a
 * atividade não muda de situação há STALE_AFTER_DAYS dias ("stale"). Sai de "Em andamento" e
 * vira só uma contagem por pessoa. `sprintEnd` é o último dia da sprint (AAAA-MM-DD).
 */
export function confirmReason(
  it: { status: string; status_changed_at?: string | null },
  sprintEnd: string | null | undefined,
  now: Date
): "expired" | "stale" | null {
  if (it.status !== "in_progress") return null;
  if (sprintEnd && sprintEnd.slice(0, 10) < isoDay(now)) return "expired";
  return staleDays(it.status, it.status_changed_at, now) ? "stale" : null;
}

/** Andamento do planning atual: só as planejadas, com a mesma conta da tela do Gestor. */
export type DailyPlanning = { label: string; total: number; done: number; inProgress: number; testing: number; blocked: number };

export type DailyPerson = { name: string; done: number; hours: number; open: number; overdue: number };

/** Quantas tarefas aparecem antes de virar "+N tarefas". Concluídas, em andamento e em teste saem todas. */
export const DAILY_LIMITS = { overdue: 4, blocked: 4 };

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
 * Resumo para o WhatsApp (*negrito*, _itálico_): visão geral no topo e, por pessoa, tudo o
 * que concluiu no período e o que está em andamento agora, por projeto e com o título de cada
 * atividade (as "a confirmar" só na contagem), mais o que está impedido ou atrasado (listas cortadas em DAILY_LIMITS). As
 * tarefas em "Testando" estão com o QA: vão numa seção à parte ("Em teste (QA)"), com o tempo de cada uma, não como
 * paradas de quem fez. Sem emojis.
 */
export function formatDailyText(input: {
  now: Date;
  periodStart: Date;
  periodEnd: Date;
  /** Passou das 18h: a conta do dia está fechada. */
  closed?: boolean;
  /** Concluídas fora do expediente desde o resumo anterior: citadas à parte, sem somar. */
  outside?: { tasks: DailyTask[]; since: Date };
  done: DailyTask[];
  /** Planning atual; null quando não há nenhum em andamento. */
  planning?: DailyPlanning | null;
  /** Em andamento (Fazendo), sem as "a confirmar". */
  open: DailyTask[];
  /** Em Fazendo, mas de sprint vencida ou paradas: só a quantidade por pessoa. */
  toConfirm?: DailyTask[];
  overdue: DailyTask[];
  /** Tarefas na coluna Impedida (só entram no texto; não mudam os números enviados). */
  blocked?: DailyTask[];
  /** Tarefas em "Testando", na fila do QA. */
  awaitingQa?: DailyTask[];
}) {
  const { done, open, overdue } = input;
  const toConfirm = input.toConfirm ?? [];
  const blocked = input.blocked ?? [];
  const awaitingQa = input.awaitingQa ?? [];
  const totalHours = done.reduce((s, t) => s + Number(t.hours ?? 0), 0);

  const people = new Map<
    string,
    DailyPerson & { lists: Record<"done" | "open" | "toConfirm" | "overdue" | "blocked", DailyTask[]> }
  >();
  const row = (name: string) => {
    if (!people.has(name)) {
      people.set(name, {
        name,
        done: 0,
        hours: 0,
        open: 0,
        overdue: 0,
        lists: { done: [], open: [], toConfirm: [], overdue: [], blocked: [] },
      });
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
  for (const t of toConfirm) row(t.person).lists.toConfirm.push(t);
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
      b.lists.toConfirm.length - a.lists.toConfirm.length ||
      a.name.localeCompare(b.name)
  );

  const lines: string[] = [];
  const day = input.periodStart;
  lines.push(`*RESUMO DIÁRIO · ${fmtDate(day)} (${WEEKDAYS_FULL[local(day).weekday]})*`);
  lines.push(`Concluídas das ${fmtClock(day)} às ${fmtClock(input.periodEnd)}${input.closed === false ? " (parcial)" : ""}`);
  const plan = input.planning;
  if (plan?.total) {
    const todo = plan.total - plan.done - plan.inProgress - plan.testing - plan.blocked;
    const parts = [`${plan.inProgress} em andamento`];
    if (plan.testing) parts.push(`${plan.testing} em teste`);
    if (plan.blocked) parts.push(plural(plan.blocked, "impedida", "impedidas"));
    parts.push(`${todo} a fazer`);
    lines.push("", `*Planning · ${plan.label}*`);
    lines.push(`${plan.done} de ${plural(plan.total, "concluída", "concluídas")} (${Math.round((plan.done / plan.total) * 100)}%)`);
    lines.push(parts.join(" · "));
  }
  lines.push("");
  lines.push("*Visão geral*");
  lines.push(
    `${plural(done.length, "concluída", "concluídas")} · ${open.length} em andamento · ${plural(overdue.length, "atrasada", "atrasadas")}`
  );
  lines.push(`Horas das tarefas concluídas: ${shortTime(totalHours)}`);
  const outside = input.outside?.tasks ?? [];
  if (input.outside && outside.length) {
    lines.push(
      `Fora do horário, desde ${fmtDate(input.outside.since)} às ${fmtClock(input.outside.since)}: ${plural(outside.length, "concluída", "concluídas")} (à parte, não somadas)`
    );
  }
  if (toConfirm.length) {
    lines.push(`${toConfirm.length} a confirmar (sprint vencida ou ${STALE_AFTER_DAYS}+ dias sem mudar de situação)`);
  }
  if (blocked.length) {
    lines.push(`${plural(blocked.length, "impedida", "impedidas")}`);
  }
  if (awaitingQa.length) {
    lines.push(`${awaitingQa.length} em teste (QA)`);
  }

  const list = (title: string, items: DailyTask[], max: number, tail: (t: DailyTask) => string = () => "") => {
    if (!items.length) return;
    if (title) lines.push(title);
    for (const t of items.slice(0, max)) {
      const extra = tail(t);
      lines.push(`• ${t.project} — ${oneLine(t.title)}${extra ? ` (${extra})` : ""}`);
    }
    const rest = items.length - max;
    if (rest > 0) lines.push(`• e mais ${plural(rest, "tarefa", "tarefas")}`);
  };

  /** Lista completa, com o nome do projeto uma vez só. */
  const byProject = (title: string, items: DailyTask[], tail: (t: DailyTask) => string = () => "") => {
    if (!items.length) return;
    if (title) lines.push(title);
    for (const [project, tasks] of groupBy(items, (t) => t.project)) {
      lines.push(`_${project.trim()}_`);
      for (const t of tasks) {
        const extra = tail(t);
        lines.push(`• ${oneLine(t.title)}${extra ? ` (${extra})` : ""}`);
      }
    }
  };
  const spent = (t: DailyTask) => (Number(t.hours ?? 0) > 0 ? shortTime(Number(t.hours)) : "");

  for (const p of rows) {
    const head = [plural(p.done, "concluída", "concluídas")];
    if (p.done && p.hours) head.push(shortTime(p.hours));
    lines.push("", `*${p.name}* · ${head.join(" · ")}`);
    byProject(p.lists.done.length > 1 ? "Concluídas:" : "Concluída:", p.lists.done, spent);
    // Impedidas antes das abertas: é o que precisa de ajuda para andar.
    list(p.lists.blocked.length > 1 ? "Impedidas:" : "Impedida:", p.lists.blocked, DAILY_LIMITS.blocked, (t) => {
      const since = t.blocked_days ? `há ${plural(t.blocked_days, "dia", "dias")}` : "desde hoje";
      return t.blocked_reason ? `${since}: ${t.blocked_reason}` : since;
    });
    byProject("Em andamento:", p.lists.open);
    const confirm = p.lists.toConfirm;
    if (confirm.length) {
      const expired = confirm.filter((t) => t.confirm === "expired").length;
      const stale = confirm.length - expired;
      const why = [
        expired ? `${expired} de sprint vencida` : "",
        stale ? `${plural(stale, "parada", "paradas")} há ${STALE_AFTER_DAYS}+ dias` : "",
      ].filter(Boolean);
      lines.push(`A confirmar: ${plural(confirm.length, "atividade", "atividades")} (${why.join(", ")})`);
    }
    list(p.lists.overdue.length > 1 ? "Atrasadas:" : "Atrasada:", p.lists.overdue, DAILY_LIMITS.overdue, (t) =>
      t.due_date ? `venceu ${fmtDate(new Date(t.due_date))}` : ""
    );
  }

  if (outside.length) {
    lines.push("", `*Concluídas fora do horário* · ${outside.length}`);
    byProject("", outside, (t) => [t.person, spent(t)].filter(Boolean).join(", "));
  }

  if (awaitingQa.length) {
    // As que esperam há mais tempo primeiro.
    const qa = [...awaitingQa].sort((a, b) => (a.qa_since ?? "9").localeCompare(b.qa_since ?? "9"));
    lines.push("", `*Em teste (QA)* · ${awaitingQa.length}`);
    byProject("", qa, (t) => {
      const time = t.qa_since ? elapsed(t.qa_since, input.now) : "";
      return [t.person, time && (time === "agora" ? "entrou agora" : `em teste há ${time}`)].filter(Boolean).join(", ");
    });
  }

  if (!rows.length && !awaitingQa.length && !outside.length) lines.push("", "Nenhuma movimentação no período.");

  return {
    text: lines.join("\n"),
    totalHours,
    people: rows.map(({ lists: _lists, ...p }) => ({ ...p, hours: Math.round(p.hours * 10) / 10 })),
  };
}

// ------------------------------------------------------------
// Sprint de referência de um projeto (resumo do dono do projeto)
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
 * Valor de um campo (ex.: status) no instante `asOf`, voltando a partir do valor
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

// ------------------------------------------------------------
// Relatório semanal: todo projeto que andou na semana
// ------------------------------------------------------------

export type WeeklyItemRow = { id: string; project_id: string; title: string; status: string; actual_minutes?: number | null };
/** Uma mudança de status (roadmap_item_activity), com de → para. */
export type ChangeEvent = { item_id: string; at: string; from: string | null; to: string | null };

/** Semanas olhadas para calcular o ritmo, e em quantas precisa haver entrega para arriscar previsão. */
export const PACE_WEEKS = 4;
const PACE_MIN_WEEKS = 2;
const FORECAST_MAX_WEEKS = 12;

/** % de atividades concluídas: 100 só com tudo pronto, 0 só sem nada pronto. */
export function donePct(done: number, total: number) {
  return pctWithTesting(done, 0, total);
}

/** Semanas até terminar o que falta, no ritmo das últimas semanas; null sem base para prever. */
export function forecastWeeks(remaining: number, deliveriesByWeek: number[]) {
  if (remaining <= 0 || deliveriesByWeek.filter((n) => n > 0).length < PACE_MIN_WEEKS) return null;
  const pace = deliveriesByWeek.reduce((s, n) => s + n, 0) / deliveriesByWeek.length;
  const weeks = Math.ceil(remaining / pace);
  return weeks <= FORECAST_MAX_WEEKS ? weeks : null;
}

export type WeeklyProject = {
  id?: string;
  name: string;
  /** Diário de atividades: não tem um total planejado, então não tem %. */
  isLog?: boolean;
  /** % do projeto inteiro no fim e no começo da semana (o destaque da barra é a diferença). */
  pct: number;
  pctBefore: number;
  deliveries: number;
  remaining: number;
  forecastWeeks?: number | null;
  /** Frase simples, revisada pelo Admin. */
  phrase?: string | null;
  /** Títulos do que foi concluído na semana: base da frase da IA; não vão para o PDF. */
  titles?: string[];
  /** Os mesmos títulos com o tempo gasto: base das demandas principais. */
  done?: { title: string; minutes: number }[];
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

/** Desde quando o histórico de status importa: o ritmo das últimas semanas e a semana anterior. */
export const historyStart = (end: Date) => new Date(end.getTime() - PACE_WEEKS * 7 * DAY_MS);

/**
 * O que cada projeto andou no período:
 *   * entregas = atividades concluídas no fim do período que não estavam concluídas no começo
 *     (reaberta e concluída de novo não conta duas vezes);
 *   * % = concluídas sobre todas as atividades do projeto que existiam no fim do período;
 *     "antes" usa o mesmo total, então atividade nova nunca faz a semana parecer negativa;
 *   * previsão = o que falta, no ritmo das últimas semanas.
 * Projeto sem entrega, mas com atividade que começou, foi a teste ou travou, volta só pelo
 * nome (inProgress). Sem movimento nenhum, não aparece.
 * `statusEvents` em ordem crescente, desde historyStart ou antes do começo do período.
 */
export function buildWeeklyReport(input: {
  projects: { id: string; name: string; project_type?: string | null }[];
  items: WeeklyItemRow[];
  statusEvents: ChangeEvent[];
  period: { start: Date; end: Date };
}) {
  const { start, end } = input.period;
  const itemsByProject = groupBy(input.items, (i) => i.project_id);
  const eventsByItem = groupBy(input.statusEvents, (e) => e.item_id);
  const statusAt = (it: WeeklyItemRow, at: Date) =>
    valueAt<string | null>(it.status, eventsByItem.get(it.id), at);
  const deliveredIn = (items: WeeklyItemRow[], from: Date, to: Date) =>
    items.filter((it) => statusAt(it, to) === "done" && statusAt(it, from) !== "done");
  const weeksAgo = (k: number) => new Date(end.getTime() - k * 7 * DAY_MS);

  const projects: WeeklyProject[] = [];
  const inProgress: string[] = [];
  let previousDeliveries = 0;
  for (const p of input.projects) {
    const items = itemsByProject.get(p.id) ?? [];
    const previousStart = new Date(start.getTime() - 7 * DAY_MS);
    previousDeliveries += deliveredIn(items, previousStart, start).length;

    const delivered = deliveredIn(items, start, end);
    if (!delivered.length) {
      const moved = items.some((it) =>
        (eventsByItem.get(it.id) ?? []).some((e) => {
          const t = new Date(e.at).getTime();
          return t >= start.getTime() && t < end.getTime() && ["in_progress", "testing", "blocked"].includes(e.to ?? "");
        })
      );
      if (moved) inProgress.push(p.name);
      continue;
    }
    const total = items.filter((it) => statusAt(it, end)).length;
    const done = items.filter((it) => statusAt(it, end) === "done").length;
    const byWeek = Array.from({ length: PACE_WEEKS }, (_, k) => deliveredIn(items, weeksAgo(k + 1), weeksAgo(k)).length);
    const isLog = p.project_type === "log";
    projects.push({
      id: p.id,
      name: p.name.trim(),
      isLog,
      pct: donePct(done, total),
      pctBefore: donePct(done - delivered.length, total),
      deliveries: delivered.length,
      remaining: total - done,
      forecastWeeks: isLog ? null : forecastWeeks(total - done, byWeek),
      titles: delivered.map((it) => it.title),
      done: delivered.map((it) => ({ title: it.title, minutes: Number(it.actual_minutes ?? 0) })),
    });
  }
  projects.sort((a, b) => b.deliveries - a.deliveries || a.name.localeCompare(b.name, "pt-BR"));
  inProgress.sort((a, b) => a.localeCompare(b, "pt-BR"));
  return { projects, inProgress, deliveries: projects.reduce((s, p) => s + p.deliveries, 0), previousDeliveries };
}

/** "Faltam 13 atividades, cerca de 2 semanas no ritmo atual". */
export function outlook(p: Pick<WeeklyProject, "remaining" | "forecastWeeks" | "isLog">) {
  if (p.isLog) return "Demandas do dia a dia";
  if (!p.remaining) return "Tudo que estava planejado foi entregue";
  const left = `${p.remaining === 1 ? "Falta" : "Faltam"} ${plural(p.remaining, "atividade", "atividades")}`;
  return p.forecastWeeks ? `${left}, cerca de ${plural(p.forecastWeeks, "semana", "semanas")} no ritmo atual` : left;
}

// ------------------------------------------------------------
// Textos da semana, revisados na tela Disparos
// ------------------------------------------------------------

export type WeeklyContent = {
  week: string;
  phrases: Record<string, string>;
  highlights: string;
  /** Quando a IA preparou o rascunho automático da semana: dali em diante vale o que está salvo. */
  ai_at?: string | null;
};

/**
 * Frases por projeto e demandas principais (report_settings.weekly_content). Só valem para a
 * semana em que foram escritos: o texto de uma semana nunca sai na seguinte.
 */
export function weeklyContentFor(raw: unknown, week: string): WeeklyContent {
  const c = (raw ?? {}) as Partial<WeeklyContent>;
  if (c.week !== week) return { week, phrases: {}, highlights: "", ai_at: null };
  return { week, phrases: c.phrases ?? {}, highlights: c.highlights ?? "", ai_at: c.ai_at ?? null };
}

/** O rascunho da IA só preenche o que está em branco: o texto salvo pelo Admin sempre vale. */
export function fillWeeklyContent(
  saved: WeeklyContent,
  draft: { phrases: Record<string, string>; highlights: string },
  at: Date
): WeeklyContent {
  const phrases = { ...draft.phrases };
  for (const [id, text] of Object.entries(saved.phrases)) if (text.trim()) phrases[id] = text;
  return {
    week: saved.week,
    phrases,
    highlights: saved.highlights.trim() ? saved.highlights : draft.highlights,
    ai_at: at.toISOString(),
  };
}

/** Horas antes do envio em que a IA prepara os textos e o Admin é avisado. */
export const WEEKLY_DRAFT_LEAD_HOURS = 2;

/** É a hora de preparar os textos do semanal? */
export const isWeeklyDraftTime = (
  s: { enabled: boolean; send_hour: number; weekdays: number[] },
  now: Date
) => {
  const p = local(now);
  return s.enabled && s.weekdays.includes(p.weekday) && p.hour === Math.max(0, s.send_hour - WEEKLY_DRAFT_LEAD_HOURS) && p.hour < s.send_hour;
};

/** 62 → "▓▓▓▓▓▓░░░░": 10 blocos, cada um vale 10%; um bloco só enche quando completa. */
export function progressBar(pct: number) {
  const filled = Math.max(0, Math.min(10, Math.floor(pct / 10)));
  return "▓".repeat(filled) + "░".repeat(10 - filled);
}

/** Versão em texto do semanal: fica no histórico e serve de reserva do PDF. */
export function formatWeeklyText(input: {
  periodStart: Date;
  periodEnd: Date;
  projects: WeeklyProject[];
  inProgress?: string[];
}) {
  const lines = [`*Time Inovação · Semana ${fmtDate(input.periodStart)} a ${fmtDate(input.periodEnd)}*`];
  if (!input.projects.length) lines.push("", "Nenhuma entrega na semana.");
  for (const p of input.projects) {
    const delivered = `${plural(p.deliveries, "entrega", "entregas")} na semana`;
    lines.push("", `*${p.name}*`, p.isLog ? delivered : `${progressBar(p.pct)} ${p.pct}% · ${delivered}`);
    if (p.phrase) lines.push(p.phrase);
    if (!p.isLog) lines.push(outlook(p));
  }
  if (input.inProgress?.length) lines.push("", `Também em andamento: ${input.inProgress.join(", ")}`);
  return lines.join("\n");
}

/** "weekly:2026-W45" → 45 */
export function weekNumberFromKey(key: string): number | null {
  const m = /W(\d{1,2})$/.exec(key);
  return m ? Number(m[1]) : null;
}

/** Legenda curta que vai junto com o PDF no grupo. */
export function formatWeeklyCaption(input: {
  periodStart: Date;
  periodEnd: Date;
  weekNumber: number | null;
  projects: { deliveries: number }[];
}) {
  const week = input.weekNumber ? `Semana ${input.weekNumber} · ` : "";
  const n = input.projects.length;
  const deliveries = input.projects.reduce((s, p) => s + p.deliveries, 0);
  return [
    "*Time Inovação · Acompanhamento semanal*",
    `${week}${fmtDate(input.periodStart)} a ${fmtDate(input.periodEnd)}`,
    "",
    ...(n
      ? [
          `${plural(deliveries, "entrega", "entregas")} em ${plural(n, "projeto", "projetos")} nesta semana.`,
          "O avanço de cada projeto está no PDF.",
        ]
      : ["Nenhuma entrega na semana."]),
  ].join("\n");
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
