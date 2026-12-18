import { supabase } from "@/integrations/supabase/client";
import { taskKey } from "@/lib/task-key";
import { personName } from "@/lib/team-metrics";
import { fold } from "@/lib/transcript";
import { matchesPerson, type PersonFilter } from "@/lib/person-filter";

/**
 * Bugs: toda atividade é "Tarefa" ou "Bug" (roadmap_items.kind). O bug fica no projeto onde o
 * erro aconteceu; o botão Registrar bug escolhe sozinho a sprint (semana > sprint do projeto >
 * backlog). O card fixo Bugs (tela Projetos) abre o quadro com os bugs de todos os projetos.
 */
export type TaskKind = "task" | "bug";

export const kindLabels: Record<TaskKind, string> = { task: "Tarefa", bug: "Bug" };

export type BugRow = {
  id: string;
  task_number: number | null;
  task_prefix: string | null;
  title: string;
  status: string;
  /** Quem testa em Testando ("qa" ou "self"); vem da migration 20270117000000. */
  test_mode?: string;
  priority: string;
  task_type: string | null;
  project_id: string;
  project_name: string;
  assignee_id: string | null;
  assignee_email: string | null;
  assignee_display_name: string | null;
  assignee_avatar_url: string | null;
  reporter_id: string | null;
  reporter_email: string | null;
  reporter_display_name: string | null;
  actual_minutes: number | null;
  created_at: string;
  completed_at: string | null;
  sprint_title: string | null;
  can_open: boolean;
  /** Só para quem é do projeto (ou Admin). */
  description: string | null;
};

export async function fetchBugs(): Promise<BugRow[]> {
  const { data, error } = await supabase.rpc("list_bugs");
  if (error) throw error;
  return (data as unknown as BugRow[] | null) ?? [];
}

export type BugInput = {
  projectId: string;
  title: string;
  description: string;
  fixed: boolean;
  actualMinutes: number | null;
  assigneeId: string | null;
  priority: string;
  taskType: string | null;
};

export type ReportedBug = { id: string; key: string | null; sprint: string | null };

export async function reportBug(input: BugInput): Promise<ReportedBug> {
  const { data, error } = await supabase.rpc("report_bug", {
    _project_id: input.projectId,
    _title: input.title.trim(),
    _description: input.description.trim() || null,
    _fixed: input.fixed,
    _actual_minutes: input.fixed ? input.actualMinutes : null,
    _assignee_id: input.assigneeId,
    _priority: input.priority,
    _task_type: input.taskType,
  });
  if (error) throw error;
  return data as unknown as ReportedBug;
}

/** Frase de sucesso: "HP-42 registrado na sprint Semana 07/12 a 11/12." */
export function reportedMessage(r: ReportedBug, fixed: boolean) {
  const what = r.key ? `Bug ${r.key}` : "Bug";
  const where = r.sprint ? `na sprint "${r.sprint}"` : "no backlog do projeto";
  return `${what} registrado ${fixed ? "como corrigido " : ""}${where}.`;
}

export const bugKey = (b: Pick<BugRow, "task_prefix" | "task_number">) => taskKey(b.task_prefix, b.task_number);

export const isOpenBug = (b: Pick<BugRow, "status">) => b.status !== "done";

export const bugPerson = (email: string | null, displayName: string | null) => displayName?.trim() || personName(email);

export type BugStatusFilter = "all" | "open" | "fixed";
export type BugPeriod = "7" | "30" | "90" | "all";

/** Corrigidos: pela data da correção, dentro do período. Abertos aparecem sempre. */
export function filterBugs(
  bugs: BugRow[],
  opts: { status: BugStatusFilter; projectId: string | "all"; period: BugPeriod; search: string; now?: Date; person?: PersonFilter; userId?: string | null }
) {
  const since = opts.period === "all" ? null : (opts.now ?? new Date()).getTime() - Number(opts.period) * 86_400_000;
  const q = fold(opts.search.trim());
  return bugs.filter((b) => {
    if (opts.status === "open" && !isOpenBug(b)) return false;
    if (opts.status === "fixed" && isOpenBug(b)) return false;
    if (opts.projectId !== "all" && b.project_id !== opts.projectId) return false;
    if (!matchesPerson(b.assignee_id, opts.person ?? "all", opts.userId)) return false;
    if (since !== null && !isOpenBug(b) && new Date(b.completed_at ?? b.created_at).getTime() < since) return false;
    if (!q) return true;
    return [bugKey(b) ?? "", b.title, b.project_name, bugPerson(b.assignee_email, b.assignee_display_name)].some((v) => fold(v).includes(q));
  });
}

export type ProjectBugCount = { projectId: string; name: string; open: number; fixed: number; minutes: number };

/** Contagem por projeto (mais bugs primeiro): abertos e corrigidos da lista recebida. */
export function countByProject(bugs: BugRow[]): ProjectBugCount[] {
  const map = new Map<string, ProjectBugCount>();
  for (const b of bugs) {
    const c = map.get(b.project_id) ?? { projectId: b.project_id, name: b.project_name, open: 0, fixed: 0, minutes: 0 };
    if (isOpenBug(b)) c.open++;
    else {
      c.fixed++;
      c.minutes += b.actual_minutes ?? 0;
    }
    map.set(b.project_id, c);
  }
  return [...map.values()].sort((a, b) => b.open + b.fixed - (a.open + a.fixed) || a.name.localeCompare(b.name, "pt-BR"));
}

/** Colunas do quadro de Bugs: as mesmas de um projeto, com "Corrigindo" no lugar de "Fazendo". */
export const bugColumns = [
  { key: "backlog", label: "A fazer", colorClass: "bg-muted-foreground" },
  { key: "in_progress", label: "Corrigindo", colorClass: "bg-info" },
  { key: "testing", label: "Testando", colorClass: "bg-warning" },
  { key: "blocked", label: "Impedida", colorClass: "bg-destructive" },
  { key: "done", label: "Concluído", colorClass: "bg-success" },
];

export const bugStatusNames: Record<string, string> = Object.fromEntries(bugColumns.map((c) => [c.key, c.label]));

/** Resumo do card Bugs na tela de Projetos: abertos, impedidos e concluídos nos últimos 30 dias. */
export function summarizeBugs(bugs: BugRow[], now = new Date()) {
  const since = now.getTime() - 30 * 86_400_000;
  return {
    open: bugs.filter(isOpenBug).length,
    blocked: bugs.filter((b) => b.status === "blocked").length,
    fixed30: bugs.filter((b) => !isOpenBug(b) && new Date(b.completed_at ?? b.created_at).getTime() >= since).length,
  };
}

/** Só projetos no ar: sem status conta como ativo; concluídos e suspensos saem. */
export function activeProjects<T extends { status?: string | null }>(projects: T[]) {
  return projects.filter((p) => (p.status ?? "active") === "active");
}
