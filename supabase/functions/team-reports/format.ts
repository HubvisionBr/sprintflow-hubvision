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

function isoDay(d: Date) {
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
};

export type DailyPerson = { name: string; done: number; hours: number; open: number; overdue: number };

/** Quantas tarefas de cada tipo aparecem por pessoa antes de virar "+N tarefas". */
export const DAILY_LIMITS = { open: 4, overdue: 4 };

const WEEKDAYS_FULL = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

/** "27h", "8,5h": mais enxuto que fmtHours, para caber nas linhas do WhatsApp. */
const shortHours = (h: number) => `${hoursFmt.format(h)}h`;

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
}) {
  const { now, done, open, overdue } = input;
  const totalHours = done.reduce((s, t) => s + Number(t.hours ?? 0), 0);

  const people = new Map<string, DailyPerson & { lists: { done: DailyTask[]; open: DailyTask[]; overdue: DailyTask[] } }>();
  const row = (name: string) => {
    if (!people.has(name)) {
      people.set(name, { name, done: 0, hours: 0, open: 0, overdue: 0, lists: { done: [], open: [], overdue: [] } });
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
  lines.push(`${shortHours(totalHours)} registradas`);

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
    if (p.done && p.hours) head.push(shortHours(p.hours));
    lines.push("", `*${p.name}* · ${head.join(" · ")}`);
    list(p.lists.open, DAILY_LIMITS.open, "🔄");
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
