import { supabase } from "@/integrations/supabase/client";
import { taskKey } from "@/lib/task-key";
import { personName } from "@/lib/team-metrics";
import { fold } from "@/lib/transcript";
import { progressWithTesting } from "@/lib/qa";

/**
 * Semana do time: o andamento das atividades do planning, visível para todo mundo.
 * O banco devolve só o básico de cada tarefa (sem descrição, comentários nem anexos).
 */
export type TeamTask = {
  id: string;
  task_number: number | null;
  task_prefix: string | null;
  title: string;
  status: string;
  priority: string;
  /** "bug" = correção de erro (depois da migration de bugs). */
  kind?: string | null;
  project_id: string | null;
  project_name: string | null;
  assignee_id: string | null;
  assignee_email: string | null;
  assignee_display_name: string | null;
  assignee_avatar_url: string | null;
  estimated_minutes: number | null;
  actual_minutes: number | null;
  completed_at: string | null;
  /** A pessoa logada é do projeto (ou Admin): pode abrir a tarefa completa. */
  can_open: boolean;
};

export type TeamWeek = {
  id: string;
  week_start: string;
  week_end: string;
  /** preparing = o Admin ainda vai finalizar; as atividades novas ainda não têm código. */
  status: "preparing" | "active" | "closed";
  notes: string | null;
  tasks: TeamTask[];
};

export type TeamWeekOption = { id: string; week_start: string; week_end: string; status: string };

export async function fetchTeamWeeks(): Promise<TeamWeekOption[]> {
  const { data, error } = await supabase.rpc("team_weeks");
  if (error) throw error;
  return data ?? [];
}

/** Sem id: a semana em andamento. null = nenhuma semana para mostrar. */
export async function fetchTeamWeek(planningId: string | null): Promise<TeamWeek | null> {
  const { data, error } = await supabase.rpc("team_week", { _planning_id: planningId });
  if (error) throw error;
  return (data as unknown as TeamWeek | null) ?? null;
}

export type StatusFilter = "all" | "backlog" | "in_progress" | "testing" | "blocked" | "done";
export type GroupBy = "person" | "project";

export const statusFilters: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "backlog", label: "A fazer" },
  { value: "in_progress", label: "Fazendo" },
  { value: "testing", label: "Testando" },
  { value: "blocked", label: "Impedidas" },
  { value: "done", label: "Concluídas" },
];

export const teamTaskKey = (t: TeamTask) => taskKey(t.task_prefix, t.task_number);

export const assigneeName = (t: TeamTask) => t.assignee_display_name?.trim() || personName(t.assignee_email);

export type Progress = { done: number; testing: number; total: number; doneMinutes: number; plannedMinutes: number; percent: number };

export function progressOf(tasks: TeamTask[]): Progress {
  const { done, testing, percent } = progressWithTesting(tasks);
  const plannedMinutes = tasks.reduce((s, t) => s + (t.estimated_minutes ?? 0), 0);
  const doneMinutes = tasks.reduce((s, t) => s + (t.actual_minutes ?? 0), 0);
  return { done, testing, total: tasks.length, doneMinutes, plannedMinutes, percent };
}

/** Busca no código, no título, no projeto e no responsável, sem diferenciar acento nem maiúscula. */
export function filterTasks(tasks: TeamTask[], status: StatusFilter, search: string) {
  const q = fold(search.trim());
  return tasks.filter((t) => {
    if (status !== "all" && t.status !== status) return false;
    if (!q) return true;
    return [teamTaskKey(t) ?? "", t.title, t.project_name ?? "", assigneeName(t)].some((v) => fold(v).includes(q));
  });
}

/** Ordem dentro do grupo: impedidas, fazendo, testando, a fazer e por último concluídas. */
const statusRank: Record<string, number> = { blocked: 0, in_progress: 1, testing: 2, backlog: 3, done: 4 };

export type TaskGroup = { key: string; label: string; avatarUrl?: string | null; tasks: TeamTask[]; progress: Progress };

/** `meId`: no agrupamento por pessoa, o grupo de quem está vendo vem primeiro. */
export function groupTasks(tasks: TeamTask[], by: GroupBy, meId?: string | null): TaskGroup[] {
  const map = new Map<string, { label: string; avatarUrl?: string | null; tasks: TeamTask[] }>();
  for (const t of tasks) {
    const key = by === "person" ? t.assignee_id ?? "none" : t.project_id ?? "none";
    const label = by === "person" ? (t.assignee_id ? assigneeName(t) : "Sem responsável") : t.project_name ?? "Sem projeto";
    const g = map.get(key) ?? { label, avatarUrl: by === "person" ? t.assignee_avatar_url : undefined, tasks: [] };
    g.tasks.push(t);
    map.set(key, g);
  }
  return [...map.entries()]
    .map(([key, g]) => ({
      key,
      label: g.label,
      avatarUrl: g.avatarUrl,
      tasks: [...g.tasks].sort((a, b) => (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9) || (a.task_number ?? 0) - (b.task_number ?? 0)),
      progress: progressOf(g.tasks),
    }))
    .sort((a, b) => (a.key === b.key ? 0 : a.key === meId ? -1 : b.key === meId ? 1 : a.key === "none" ? 1 : b.key === "none" ? -1 : a.label.localeCompare(b.label, "pt-BR")));
}

/** Tarefas de uma pessoa separadas por projeto, na ordem em que aparecem (o nome do projeto sai uma vez só). */
export function splitByProject(tasks: TeamTask[]): { key: string; label: string; tasks: TeamTask[] }[] {
  const map = new Map<string, { key: string; label: string; tasks: TeamTask[] }>();
  for (const t of tasks) {
    const key = t.project_id ?? "none";
    const b = map.get(key) ?? { key, label: t.project_name ?? "Sem projeto", tasks: [] };
    b.tasks.push(t);
    map.set(key, b);
  }
  return [...map.values()];
}

/** Resumo de uma linha do grupo: o que está acontecendo agora. */
export function groupHeadline(tasks: TeamTask[]): { status: string; text: string } {
  const of = (s: string) => tasks.filter((t) => t.status === s);
  const titled = (list: TeamTask[]) => `${list[0].title}${list.length > 1 ? ` e mais ${list.length - 1}` : ""}`;
  const doing = of("in_progress");
  if (doing.length) return { status: "in_progress", text: titled(doing) };
  const blocked = of("blocked");
  if (blocked.length) return { status: "blocked", text: `Impedida: ${titled(blocked)}` };
  const testing = of("testing").length;
  if (testing) return { status: "testing", text: `${testing} em teste` };
  if (tasks.length && tasks.every((t) => t.status === "done")) return { status: "done", text: "Tudo concluído" };
  return { status: "backlog", text: "Nada em andamento agora" };
}

/** "1h30", "45min", "2h". */
export function formatMinutes(min: number | null | undefined) {
  const m = Math.max(0, Math.round(min ?? 0));
  if (m < 60) return `${m}min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h${String(r).padStart(2, "0")}` : `${h}h`;
}
