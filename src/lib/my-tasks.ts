import { isBefore, parseISO, startOfDay } from "date-fns";
import { staleDays, taskKey } from "@/lib/task-key";
import type { PlanTask } from "@/lib/plan-origin";
import { fold } from "@/lib/transcript";
import { byPriority as comparePriority, isTop } from "@/lib/urgency";

/**
 * Minhas tarefas: o que está com a pessoa logada, de todos os projetos, separado por
 * situação (atrasadas, impedidas, em andamento, a fazer e concluídas na semana).
 */
export type MyTask = {
  id: string;
  title: string;
  status: string;
  priority: string;
  due_date: string | null;
  project_id: string | null;
  sprint_id: string | null;
  updated_at: string;
  task_number?: number | null;
  status_changed_at?: string | null;
  clock_started_at?: string | null;
  completed_at?: string | null;
  actual_minutes?: number | null;
  kind?: string | null;
  is_top?: boolean | null;
} & PlanTask;

export type MyProject = { id: string; name: string; task_prefix?: string | null; project_type?: string | null };

export type MySection = "top" | "overdue" | "blocked" | "doing" | "todo" | "inbox" | "planned" | "done";

/** Prioridade só aparece quando chama atenção (Alta ou Crítica); Média e Baixa são o normal. */
export const showsPriority = (priority: string | null | undefined) => priority === "high" || priority === "critical";

export function isOverdue(t: MyTask, today = startOfDay(new Date())) {
  return t.status !== "done" && t.status !== "blocked" && !!t.due_date && isBefore(parseISO(t.due_date), today);
}

/** Separa as tarefas nas seções da tela, cada uma na ordem em que convém trabalhar. */
export function groupMyTasks(all: MyTask[], now = new Date()) {
  const today = startOfDay(now);
  const late = (t: MyTask) => isOverdue(t, today);
  // Em teste a parte da pessoa já foi entregue: fica em andamento, com o selo.
  const top = all.filter((t) => isTop(t) && t.status !== "testing");
  const tasks = all.filter((t) => !top.includes(t));
  const byPriority = (a: MyTask, b: MyTask) =>
    comparePriority(a, b) ||
    (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999");
  return {
    top: top.sort(byPriority),
    overdue: tasks.filter(late).sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? "")),
    // Impedidas aparecem à parte, mesmo com prazo vencido: o que falta é destravar.
    blocked: tasks
      .filter((t) => t.status === "blocked")
      .sort((a, b) => (a.status_changed_at ?? "").localeCompare(b.status_changed_at ?? "")),
    doing: tasks
      .filter((t) => (t.status === "in_progress" || t.status === "testing") && !late(t))
      .sort(
        (a, b) =>
          (staleDays(b.status, b.status_changed_at) ?? 0) - (staleDays(a.status, a.status_changed_at) ?? 0) ||
          byPriority(a, b),
      ),
    todo: tasks.filter((t) => t.status === "backlog" && !late(t)).sort(byPriority),
    done: tasks
      .filter((t) => t.status === "done")
      .sort((a, b) => (b.completed_at ?? b.updated_at).localeCompare(a.completed_at ?? a.updated_at)),
  };
}

/** Busca sem acento no código, título e nome do projeto. */
export function matchesSearch(search: string, values: (string | null | undefined)[]) {
  const q = fold(search.trim());
  if (!q) return true;
  return values.some((v) => !!v && fold(v).includes(q));
}

export function myTaskKey(t: MyTask, projects: Map<string, MyProject>) {
  const project = t.project_id ? projects.get(t.project_id) : undefined;
  return taskKey(project?.task_prefix, t.task_number);
}

export function filterMyTasks(
  tasks: MyTask[],
  projects: Map<string, MyProject>,
  opts: { search: string; projectId: string },
) {
  return tasks.filter((t) => {
    if (opts.projectId !== "all" && t.project_id !== opts.projectId) return false;
    const project = t.project_id ? projects.get(t.project_id) : undefined;
    return matchesSearch(opts.search, [t.title, myTaskKey(t, projects), project?.name]);
  });
}

export type Page<T> = { items: T[]; page: number; pages: number; from: number; to: number; total: number };

/** Página `page` (começa em 0) de `size` itens; página fora do limite vai para a última. */
export function paginate<T>(list: T[], page: number, size = 10): Page<T> {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const p = Math.min(Math.max(0, page), pages - 1);
  const items = list.slice(p * size, p * size + size);
  return { items, page: p, pages, from: list.length ? p * size + 1 : 0, to: p * size + items.length, total: list.length };
}

/** Endereço que abre a tarefa: quadro da sprint, Diário (projeto de apontamento) ou Roadmap. */
export function myTaskHref(t: Pick<MyTask, "id" | "project_id" | "sprint_id">, project?: MyProject) {
  if (!t.project_id) return null;
  if (t.sprint_id) return `/sprint-board?project=${t.project_id}&sprint=${t.sprint_id}&task=${t.id}`;
  if (project?.project_type === "log") return `/log?project=${t.project_id}&task=${t.id}`;
  return `/roadmap?project=${t.project_id}&task=${t.id}`;
}
