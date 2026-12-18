import { supabase } from "@/integrations/supabase/client";
import { countWorkDays, planningLabel } from "@/lib/planning";
import { toIsoDate } from "@/lib/dates";
import { isMissingFunction, type PlanOrigin } from "@/lib/plan-origin";
import { fold } from "@/lib/transcript";
import { taskKey } from "@/lib/task-key";
import { DEFAULT_CAPACITY, datesBetween, isoWeekdayOf, rangeCapacityMinutes } from "@/lib/work-capacity";

/**
 * Tela do Gestor: só leitura. O banco (manager_sprints, manager_sprint, manager_task) decide
 * quem entra e o que faz parte de cada sprint; aqui ficam as contas da tela.
 */
export type ManagerAccess = "manager" | "support";

export type ManagerSprintOption = {
  id: string;
  number: number | null;
  week_start: string;
  week_end: string;
  status: string;
  /** Só as planejadas. */
  total: number;
  done: number;
};

export type ManagerItem = {
  id: string;
  title: string;
  status: string;
  priority: string;
  kind: string | null;
  task_number: number | null;
  task_prefix: string | null;
  project_id: string | null;
  project_name: string;
  assignee_id: string | null;
  assignee_name: string | null;
  assignee_avatar_url: string | null;
  estimated_minutes: number | null;
  actual_minutes: number | null;
  /** true = veio do relógio; false ou ausente = informado. */
  time_measured?: boolean;
  /** Total medido pelo relógio, só referência (migration 20270114000000_tempo_do_relogio). */
  clock_minutes?: number | null;
  completed_at: string | null;
  status_changed_at: string | null;
  due_date: string | null;
  qa_reject_count: number;
  planned: boolean;
  /** sprint = do planning; unplanned = criada depois de finalizar; before = já existia antes. */
  origin: "sprint" | "unplanned" | "before";
  /** A sprint fechou sem concluir esta atividade. */
  carried: boolean;
  /** Estes quatro vêm da migration 20270107000000_origem_e_topo; sem ela, undefined. */
  created_at?: string;
  created_by_name?: string | null;
  plan_set_at?: string | null;
  is_top?: boolean;
  /** Pedido do gestor (migration 20270108000000_pedido_do_gestor). */
  manager_ask?: string | null;
};

export type ManagerPerson = {
  id: string;
  work_minutes_per_day: number | null;
  work_days: number[] | null;
  /** Ajuste feito no planning (férias, meio período); null = jornada normal. */
  available_minutes: number | null;
};

export type ManagerSprint = {
  id: string;
  number: number | null;
  week_start: string;
  week_end: string;
  status: string;
  days_off_dates: string[];
  goal: string | null;
  items: ManagerItem[];
  people: ManagerPerson[];
  /** true = people são os participantes escolhidos no planning; sem isso, é o time todo. */
  has_participants?: boolean;
};

export type ManagerTask = {
  id: string;
  description: string | null;
  created_at: string;
  started_at: string | null;
  qa_last_reject_reason: string | null;
  impediment: string | null;
  moves: { to: string | null; at: string; by: string | null }[];
};

/** null = não é da tela do Gestor. Banco sem a migration também conta como "não". */
export async function fetchManagerAccess(): Promise<ManagerAccess | null> {
  const { data, error } = await supabase.rpc("my_manager_access");
  if (error) {
    if (error.code === "PGRST202") return null;
    throw error;
  }
  return data === "manager" || data === "support" ? data : null;
}

export async function fetchManagerSprints() {
  const { data, error } = await supabase.rpc("manager_sprints");
  if (error) throw error;
  return (data as unknown as ManagerSprintOption[] | null) ?? [];
}

export async function fetchManagerSprint(id: string) {
  const { data, error } = await supabase.rpc("manager_sprint", { _planning_id: id });
  if (error) throw error;
  const sprint = data as unknown as ManagerSprint;
  // Banco sem a migration dos selos: "late" e "outside" eram os dois jeitos de não ser planejada.
  return {
    ...sprint,
    items: sprint.items.map((i) => (["sprint", "unplanned", "before"].includes(i.origin) ? i : { ...i, origin: "unplanned" as const })),
  };
}

export const managerPlan = (i: Pick<ManagerItem, "planned" | "origin">): PlanOrigin =>
  i.planned ? "planned" : i.origin === "before" ? "before" : "unplanned";

export const countPlans = (items: ManagerItem[]) => {
  const c: Record<PlanOrigin, number> = { planned: 0, unplanned: 0, before: 0 };
  for (const i of items) c[managerPlan(i)]++;
  return c;
};

export async function fetchManagerTask(id: string) {
  const { data, error } = await supabase.rpc("manager_task", { _item_id: id });
  if (error) throw error;
  return data as unknown as ManagerTask | null;
}

/** "Sprint 1" ou, nos plannings anteriores à numeração, "Semana 07/12 a 10/12". */
export const sprintName = (s: Pick<ManagerSprintOption, "number" | "week_start" | "week_end">) =>
  s.number ? `Sprint ${s.number}` : `Semana ${planningLabel(s.week_start, s.week_end)}`;

/** A sprint que abre primeiro: a em andamento ou, sem nenhuma, a mais recente. */
export const defaultSprint = (list: ManagerSprintOption[]) => list.find((s) => s.status === "active") ?? list[0] ?? null;

// Situação de cada atividade -------------------------------------------------------------
export const BUCKETS = ["backlog", "in_progress", "testing", "blocked", "rejected", "done"] as const;
export type Bucket = (typeof BUCKETS)[number];

/**
 * Cada atividade cai em um card só, para a soma fechar com o total. Reprovada = voltou do teste
 * e está em Fazendo de novo. A que a sprint fechou sem concluir conta como "a fazer" nela.
 */
export function bucketOf(i: Pick<ManagerItem, "status" | "qa_reject_count" | "carried">): Bucket {
  if (i.carried) return "backlog";
  if (i.status === "in_progress" && i.qa_reject_count > 0) return "rejected";
  return (BUCKETS as readonly string[]).includes(i.status) ? (i.status as Bucket) : "backlog";
}

export type BucketCounts = Record<Bucket, number>;

export function countBuckets(items: ManagerItem[]): BucketCounts {
  const c: BucketCounts = { backlog: 0, in_progress: 0, testing: 0, blocked: 0, rejected: 0, done: 0 };
  for (const i of items) c[bucketOf(i)]++;
  return c;
}

/** Planejadas e concluídas: as extras não enchem a barra. */
export function plannedProgress(items: ManagerItem[]) {
  const planned = items.filter((i) => i.planned);
  const done = planned.filter((i) => bucketOf(i) === "done").length;
  const testing = planned.filter((i) => bucketOf(i) === "testing").length;
  return { total: planned.length, done, testing, percent: planned.length ? Math.round((done / planned.length) * 100) : 0 };
}

// Dias -----------------------------------------------------------------------------------
export type SprintDay = {
  date: string;
  /** false = fim de semana ou feriado em que algo foi concluído. */
  work: boolean;
  state: "past" | "today" | "future";
  done: number;
  /** Não planejadas criadas neste dia. */
  added: number;
};

const doneDay = (i: ManagerItem) => (bucketOf(i) === "done" && i.completed_at ? toIsoDate(new Date(i.completed_at)) : null);

/** O dia em que uma não planejada nasceu. */
const addedDay = (i: ManagerItem) =>
  managerPlan(i) === "unplanned" && i.created_at ? toIsoDate(new Date(i.created_at)) : null;

/** Os dias úteis da sprint (e os outros em que algo aconteceu): concluídas e não planejadas novas. */
export function sprintDays(s: Pick<ManagerSprint, "week_start" | "week_end" | "days_off_dates">, items: ManagerItem[], today: string): SprintDay[] {
  const off = new Set(s.days_off_dates);
  const done = new Map<string, number>();
  const added = new Map<string, number>();
  const count = (map: Map<string, number>, d: string | null) => d && map.set(d, (map.get(d) ?? 0) + 1);
  for (const i of items) {
    count(done, doneDay(i));
    count(added, addedDay(i));
  }
  return datesBetween(s.week_start, s.week_end)
    .map((date) => ({
      date,
      work: isoWeekdayOf(date) <= 5 && !off.has(date),
      state: date < today ? ("past" as const) : date === today ? ("today" as const) : ("future" as const),
      done: done.get(date) ?? 0,
      added: added.get(date) ?? 0,
    }))
    .filter((d) => d.work || d.done > 0 || d.added > 0);
}

/** Em que dia útil a sprint está. `finished` = dias úteis que já acabaram (hoje não conta). */
export function dayProgress(s: Pick<ManagerSprint, "week_start" | "week_end" | "days_off_dates">, today: string) {
  const total = countWorkDays(s.week_start, s.week_end, s.days_off_dates);
  const current =
    today < s.week_start ? 0 : today >= s.week_end ? total : countWorkDays(s.week_start, today, s.days_off_dates);
  const isWorkToday =
    today >= s.week_start && today <= s.week_end && isoWeekdayOf(today) <= 5 && !s.days_off_dates.includes(today);
  return {
    total,
    current,
    finished: isWorkToday ? current - 1 : current,
    left: total - current,
    percent: total ? Math.round((current / total) * 100) : 0,
  };
}

/** `verb` liga o nome da sprint ao `label`: "Sprint 1 está adiantada". */
export type Pace = { tone: "ahead" | "ok" | "behind" | "none"; verb: string; label: string; detail: string };

/**
 * Compara o que foi concluído com o que se esperava pelos dias que passaram. Entre o esperado
 * até ontem e o esperado até o fim de hoje, está no ritmo.
 */
export function sprintPace(
  s: Pick<ManagerSprint, "week_start" | "week_end" | "days_off_dates" | "status">,
  p: { done: number; total: number },
  today: string
): Pace {
  const days = dayProgress(s, today);
  if (!p.total) return { tone: "none", verb: "está", label: "Sem atividades planejadas", detail: "" };
  const open = p.total - p.done;
  if (!open) return { tone: "ahead", verb: "está com", label: "Tudo entregue", detail: "Todas as planejadas foram concluídas" };
  if (s.status === "closed" || today > s.week_end)
    return { tone: "behind", verb: "", label: "Terminou com pendências", detail: `${open} de ${p.total} não foram concluídas` };
  if (today < s.week_start || !days.total) return { tone: "none", verb: "", label: "Ainda não começou", detail: "" };
  const low = Math.floor((p.total * days.finished) / days.total);
  const high = Math.ceil((p.total * days.current) / days.total);
  const rest = days.total - days.finished;
  const perDay = Math.ceil(open / Math.max(1, rest));
  const detail = `Faltam ${open}: cerca de ${perDay} por dia útil até o fim`;
  if (p.done >= high) return { tone: "ahead", verb: "está", label: "Adiantada", detail };
  if (p.done >= low) return { tone: "ok", verb: "está", label: "No ritmo", detail };
  return { tone: "behind", verb: "está", label: "Atrasada", detail };
}

// Filtros e grupos ------------------------------------------------------------------------
export type Scope = "all" | PlanOrigin;

export type ManagerFilters = {
  scope: Scope;
  bucket: Bucket | "all";
  projectId: string;
  personId: string;
  /** Concluídas neste dia. */
  day: string | null;
  /** Não planejadas criadas neste dia. */
  added: string | null;
  search: string;
};

export const NO_FILTERS: ManagerFilters = { scope: "all", bucket: "all", projectId: "all", personId: "all", day: null, added: null, search: "" };

/** Tudo menos a situação: é o que os 6 cards contam. */
export function filterScope(items: ManagerItem[], f: Omit<ManagerFilters, "bucket">) {
  const q = fold(f.search.trim());
  return items.filter(
    (i) =>
      (f.scope === "all" || f.scope === managerPlan(i)) &&
      (f.projectId === "all" || (i.project_id ?? "none") === f.projectId) &&
      (f.personId === "all" || (i.assignee_id ?? "none") === f.personId) &&
      (!f.day || doneDay(i) === f.day) &&
      (!f.added || addedDay(i) === f.added) &&
      (!q || fold(`${i.title} ${taskKey(i.task_prefix, i.task_number) ?? ""} ${i.project_name} ${i.assignee_name ?? ""}`).includes(q))
  );
}

export const filterBucket = (items: ManagerItem[], bucket: Bucket | "all") =>
  bucket === "all" ? items : items.filter((i) => bucketOf(i) === bucket);

export type ProjectSummary = {
  id: string;
  name: string;
  total: number;
  planned: number;
  counts: BucketCounts;
  percent: number;
  minutes: number;
};

export function byProject(items: ManagerItem[]): ProjectSummary[] {
  const groups = new Map<string, ManagerItem[]>();
  for (const i of items) {
    const k = i.project_id ?? "none";
    groups.set(k, [...(groups.get(k) ?? []), i]);
  }
  return [...groups.entries()]
    .map(([id, list]) => {
      const counts = countBuckets(list);
      return {
        id,
        name: list[0].project_name,
        total: list.length,
        planned: list.filter((i) => i.planned).length,
        counts,
        percent: Math.round((counts.done / list.length) * 100),
        minutes: spentMinutes(list),
      };
    })
    .sort((a, b) => b.planned - a.planned || b.total - a.total || a.name.localeCompare(b.name, "pt-BR"));
}

// Horas -----------------------------------------------------------------------------------
/** Tempo lançado. O que a sprint não concluiu fica de fora para não contar duas vezes. */
export const spentMinutes = (items: ManagerItem[]) =>
  items.reduce((sum, i) => sum + (i.carried ? 0 : i.actual_minutes ?? 0), 0);

export function sprintHours(s: ManagerSprint) {
  const available = s.people.reduce(
    (sum, p) =>
      sum +
      (p.available_minutes ??
        rangeCapacityMinutes(
          {
            work_minutes_per_day: p.work_minutes_per_day ?? DEFAULT_CAPACITY.work_minutes_per_day,
            work_days: p.work_days ?? DEFAULT_CAPACITY.work_days,
          },
          s.week_start,
          s.week_end,
          s.days_off_dates
        )),
    0
  );
  const planned = s.items.filter((i) => i.planned);
  const done = s.items.filter((i) => bucketOf(i) === "done");
  return {
    available,
    people: s.people.length,
    chosen: s.has_participants === true,
    estimated: planned.reduce((sum, i) => sum + (i.estimated_minutes ?? 0), 0),
    withEstimate: planned.filter((i) => i.estimated_minutes != null).length,
    planned: planned.length,
    spent: spentMinutes(s.items),
    spentPlanned: spentMinutes(planned),
    doneWithoutTime: done.filter((i) => !i.actual_minutes).length,
    done: done.length,
  };
}

/** O dia de uma pessoa. Medido (relógio) e informado nunca se somam na tela. */
export type ManagerHour = {
  user_id: string;
  name: string;
  avatar_url: string | null;
  date: string;
  measured: number;
  informed: number;
  done: number;
};

/** null = banco ainda sem as horas por pessoa. */
export async function fetchManagerHours(id: string): Promise<ManagerHour[] | null> {
  const { data, error } = await supabase.rpc("manager_hours", { _planning_id: id });
  if (error) {
    if (isMissingFunction(error)) return null;
    throw error;
  }
  return (data as unknown as ManagerHour[] | null) ?? [];
}

export type HourCell = { measured: number; informed: number; done: number; over: boolean };
export type HourRow = { id: string; name: string; avatar_url: string | null; days: Record<string, HourCell>; total: HourCell };

/** Pessoas nas linhas, dias nas colunas (os úteis até hoje e os outros em que houve algo). */
export function hoursByPerson(rows: ManagerHour[], s: Pick<ManagerSprint, "week_start" | "week_end" | "days_off_dates" | "people">, today: string) {
  const worked = new Set(rows.map((r) => r.date));
  const days = datesBetween(s.week_start, s.week_end).filter(
    (d) => worked.has(d) || (d <= today && isoWeekdayOf(d) <= 5 && !s.days_off_dates.includes(d))
  );
  const empty = (): HourCell => ({ measured: 0, informed: 0, done: 0, over: false });
  const add = (c: HourCell, r: ManagerHour) => {
    c.measured += r.measured;
    c.informed += r.informed;
    c.done += r.done;
  };
  const people = new Map<string, HourRow>();
  const team: HourRow = { id: "team", name: "Time", avatar_url: null, days: {}, total: empty() };
  for (const r of rows) {
    const p = people.get(r.user_id) ?? { id: r.user_id, name: r.name, avatar_url: r.avatar_url, days: {}, total: empty() };
    people.set(r.user_id, p);
    const limit = s.people.find((x) => x.id === r.user_id)?.work_minutes_per_day ?? DEFAULT_CAPACITY.work_minutes_per_day;
    for (const row of [p, team]) {
      add((row.days[r.date] ??= empty()), r);
      add(row.total, r);
    }
    // Mais que a jornada em um dia: quase sempre é tempo informado errado ou lançado de uma vez.
    if (r.measured + r.informed > limit) p.days[r.date].over = p.total.over = true;
  }
  return { days, team, people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")) };
}
