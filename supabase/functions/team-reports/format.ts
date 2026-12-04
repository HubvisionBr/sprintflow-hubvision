/**
 * Partes puras da edge function team-reports: datas no fuso de Brasília e o texto dos
 * relatórios. Sem dependência do Deno, para os testes do Vitest importarem direto.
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

export function isoDay(d: Date) {
  const p = local(d);
  return `${p.y}-${pad(p.m + 1)}-${pad(p.d)}`;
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
 * Diário: do começo do último dia de envio até agora. Na segunda, com envio de seg a sex,
 * isso cobre sexta + fim de semana.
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
  return { key: `daily:${isoDay(now)}`, start, end: now };
}

/** Semanal: os últimos 7 dias corridos, contando hoje. */
export function weeklyPeriod(now: Date) {
  const start = new Date(localMidnight(now).getTime() - 6 * DAY_MS);
  return { key: `weekly:${isoWeekKey(now)}`, start, end: now };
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

/** Quantas tarefas de cada tipo aparecem por pessoa antes de virar "+N tarefas". */
export const DAILY_LIMITS = { open: 4, overdue: 4, blocked: 4 };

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
 * concluiu e o que está em andamento ou atrasado agora. As concluídas entram só na contagem;
 * as listas são cortadas em DAILY_LIMITS para a mensagem não virar um muro.
 */
export function formatDailyText(input: {
  now: Date;
  periodStart: Date;
  periodEnd: Date;
  done: DailyTask[];
  open: DailyTask[];
  overdue: DailyTask[];
  /** Tarefas na coluna Impedida (só entram no texto; não mudam os números enviados). */
  blocked?: DailyTask[];
}) {
  const { now, done, open, overdue } = input;
  const blocked = input.blocked ?? [];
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
    (a, b) => b.done - a.done || b.open - a.open || b.overdue - a.overdue || a.name.localeCompare(b.name)
  );

  const lines: string[] = [];
  lines.push(`*RESUMO DIÁRIO · ${fmtDate(now)} (${WEEKDAYS_FULL[local(now).weekday]})*`);
  lines.push("");
  lines.push("📊 *Visão geral*");
  lines.push(
    `${plural(done.length, "concluída", "concluídas")} · ${open.length} em andamento · ${plural(overdue.length, "atrasada", "atrasadas")}`
  );
  lines.push(`${shortTime(totalHours)} registradas`);
  const stale = open.filter((t) => t.stale_days);
  if (stale.length) {
    lines.push(`⏸️ ${plural(stale.length, "parada", "paradas")} há ${STALE_AFTER_DAYS}+ dias sem mudar de status`);
  }
  if (blocked.length) {
    lines.push(`🚫 ${plural(blocked.length, "impedida", "impedidas")}`);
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
  if (!rows.length) lines.push("", "Nenhuma movimentação no período.");

  return {
    text: lines.join("\n"),
    totalHours,
    people: rows.map(({ lists: _lists, ...p }) => ({ ...p, hours: Math.round(p.hours * 10) / 10 })),
  };
}

// ------------------------------------------------------------
// Relatório semanal: progresso de cada projeto, com barra
// ------------------------------------------------------------

export type ProgressItem = {
  status: string;
  sprint_id: string | null;
  created_at: string;
  /** Quando chegou em "Concluído" pela última vez (null se não está concluída). */
  done_at: string | null;
};

export type ProgressSprint = { id: string; start_date: string; end_date: string; status: string };

/**
 * Sprint que vale para o progresso: uma não concluída. Se houver mais de uma, a que está
 * no ar hoje; se nenhuma estiver, a que começou por último.
 */
export function pickActiveSprint<T extends ProgressSprint>(sprints: T[], now: Date): T | null {
  const open = sprints.filter((s) => s.status !== "completed");
  if (!open.length) return null;
  const today = isoDay(now);
  const running = open.filter((s) => s.start_date <= today && today <= s.end_date);
  const pool = running.length ? running : open;
  return [...pool].sort((a, b) => b.start_date.localeCompare(a.start_date))[0];
}

/**
 * Progresso de um projeto agora e no começo da semana. Com sprint ativa, conta só as
 * tarefas dela; sem sprint, todas as tarefas do projeto. Sprint que começou dentro da
 * semana parte de 0%.
 */
export function projectProgress(
  items: ProgressItem[],
  sprint: Pick<ProgressSprint, "id" | "start_date"> | null,
  weekStart: Date
) {
  const scope = sprint ? items.filter((i) => i.sprint_id === sprint.id) : items;
  const total = scope.length;
  const done = scope.filter((i) => i.status === "done").length;
  const pct = percent(done, total);

  let previousPct = 0;
  const sprintIsNew = sprint && new Date(`${sprint.start_date}T00:00:00-03:00`).getTime() >= weekStart.getTime();
  if (!sprintIsNew) {
    const before = scope.filter((i) => new Date(i.created_at).getTime() < weekStart.getTime());
    const doneBefore = before.filter(
      (i) => i.status === "done" && i.done_at && new Date(i.done_at).getTime() < weekStart.getTime()
    ).length;
    previousPct = percent(doneBefore, before.length);
  }

  return { total, done, pct, previousPct, delta: pct - previousPct };
}

/**
 * % arredondado, mas 100% só com tudo concluído e 0% só sem nada concluído
 * (99,6% vira 99%, não 100%).
 */
function percent(done: number, total: number) {
  if (!total || !done) return 0;
  if (done >= total) return 100;
  return Math.min(99, Math.max(1, Math.round((done / total) * 100)));
}

/** 62 → "▓▓▓▓▓▓░░░░": 10 blocos, cada um vale 10%; um bloco só enche quando completa. */
export function progressBar(pct: number) {
  const filled = Math.max(0, Math.min(10, Math.floor(pct / 10)));
  return "▓".repeat(filled) + "░".repeat(10 - filled);
}

/**
 * Texto do semanal para o grupo geral: só o progresso de cada projeto, sem tarefas nem
 * nomes. A variação aparece só quando o projeto andou na semana.
 */
export function formatWeeklyText(input: {
  periodStart: Date;
  periodEnd: Date;
  projects: { name: string; pct: number; delta: number }[];
}) {
  const lines: string[] = [];
  lines.push(`*Time Inovação · Semana ${fmtDate(input.periodStart)} a ${fmtDate(input.periodEnd)}*`);
  const rows = [...input.projects].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  if (!rows.length) {
    lines.push("", "Nenhum projeto marcado para o relatório semanal.");
  }
  for (const p of rows) {
    const change = p.delta > 0 ? ` (+${p.delta}% na semana)` : "";
    lines.push("", `*${p.name}*`, `${progressBar(p.pct)} ${p.pct}%${change}`);
  }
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
  projects: { pct: number; delta: number }[];
}) {
  const week = input.weekNumber ? `Semana ${input.weekNumber} · ` : "";
  const lines = [
    "*Time Inovação · Acompanhamento semanal*",
    `${week}${fmtDate(input.periodStart)} a ${fmtDate(input.periodEnd)}`,
    "",
  ];
  const n = input.projects.length;
  if (!n) {
    lines.push("Nenhum projeto marcado para o relatório semanal.");
  } else {
    const avg = Math.round(input.projects.reduce((s, p) => s + p.pct, 0) / n);
    const advanced = input.projects.filter((p) => p.delta > 0).length;
    lines.push(
      `Progresso médio de ${avg}% em ${n} ${n === 1 ? "projeto" : "projetos"}` +
        (advanced ? `; ${advanced} ${advanced === 1 ? "avançou" : "avançaram"} na semana.` : "."),
      "O detalhe de cada projeto está no PDF."
    );
  }
  return lines.join("\n");
}

/**
 * Nome do arquivo no WhatsApp: a semana do envio, para o grupo achar fácil depois.
 * "Time Inovação - Semana 45 - 31-10 a 06-11.pdf" (sem "/", que não pode em nome de arquivo).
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
