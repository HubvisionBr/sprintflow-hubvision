import { supabase } from "@/integrations/supabase/client";
import { parseLocalDate } from "@/lib/utils";

/**
 * Sprint da equipe: uma sprint com vários projetos (tabela sprint_projects).
 * sprints.project_id é só o projeto "principal"; a lista completa vem de project_ids.
 */
export type TeamSprint = {
  id: string;
  title: string;
  goal: string | null;
  start_date: string;
  end_date: string;
  status: string;
  finished_at: string | null;
  user_id: string;
  project_id: string | null;
  project_ids: string[];
};

type SprintRow = Omit<TeamSprint, "project_ids"> & { sprint_projects?: { project_id: string }[] | null };

const toTeamSprint = (r: SprintRow): TeamSprint => {
  const { sprint_projects, ...rest } = r;
  const ids = (sprint_projects ?? []).map((p) => p.project_id);
  // Banco sem a migration da sprint da equipe: usa o projeto da sprint.
  return { ...rest, project_ids: ids.length ? ids : rest.project_id ? [rest.project_id] : [] };
};

export const isSprintClosed = (s: Pick<TeamSprint, "status" | "finished_at">) =>
  s.status === "completed" || !!s.finished_at;

const COLUMNS = "id, title, goal, start_date, end_date, status, finished_at, user_id, project_id, sprint_projects(project_id)";

/** Todas as sprints que a pessoa enxerga (as dos projetos de que participa; Admin, todas). */
export async function fetchTeamSprints() {
  const { data, error } = await supabase.from("sprints").select(COLUMNS).order("start_date", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as SprintRow[]).map(toTeamSprint);
}

/** Sprints de que um projeto participa. */
export async function fetchProjectSprints(projectId: string) {
  const { data, error } = await supabase
    .from("sprints")
    .select("id, title, goal, start_date, end_date, status, finished_at, user_id, project_id, created_at, updated_at, sprint_projects!inner(project_id)")
    .eq("sprint_projects.project_id", projectId)
    .order("start_date", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as (SprintRow & { created_at: string; updated_at: string })[];
}

/** Ids das sprints de um projeto (para filtros). */
export async function fetchProjectSprintIds(projectId: string) {
  const { data, error } = await supabase.from("sprint_projects").select("sprint_id").eq("project_id", projectId);
  if (error) throw error;
  return (data ?? []).map((r) => r.sprint_id);
}

export async function fetchTeamSprint(id: string) {
  const { data, error } = await supabase.from("sprints").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? toTeamSprint(data as unknown as SprintRow) : null;
}

export async function createTeamSprint(input: {
  title: string;
  goal: string;
  start_date: string;
  end_date: string;
  project_ids: string[];
}) {
  const { data, error } = await supabase.rpc("create_team_sprint", {
    _title: input.title.trim(),
    _goal: input.goal.trim() || null,
    _start_date: input.start_date,
    _end_date: input.end_date,
    _project_ids: input.project_ids,
  });
  if (error) throw error;
  return data as string;
}

export async function updateSprintDetails(id: string, data: { title: string; goal: string; start_date: string; end_date: string }) {
  const { error } = await supabase
    .from("sprints")
    .update({ title: data.title.trim(), goal: data.goal.trim() || null, start_date: data.start_date, end_date: data.end_date })
    .eq("id", id);
  if (error) throw error;
}

/** Troca os projetos da sprint. Devolve quantas tarefas abertas voltaram para o backlog. */
export async function setSprintProjects(id: string, projectIds: string[], justification?: string) {
  const { data, error } = await supabase.rpc("set_sprint_projects", {
    _sprint_id: id,
    _project_ids: projectIds,
    _justification: justification?.trim() || undefined,
  });
  if (error) throw error;
  return (data as number) ?? 0;
}

/** Exclui a sprint; as tarefas dela voltam para o backlog. Devolve quantas voltaram. */
export async function deleteSprint(id: string, justification?: string) {
  const { data, error } = await supabase.rpc("delete_sprint", {
    _sprint_id: id,
    _justification: justification?.trim() || undefined,
  });
  if (error) throw error;
  return (data as number) ?? 0;
}

// ------------------------------------------------------------
// Sobreposição
// ------------------------------------------------------------

export type OverlapConflict = { sprint: TeamSprint; sharedProjectIds: string[] };

/** Duas faixas de datas (yyyy-mm-dd, inclusivas) se cruzam? */
export function datesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string) {
  return aStart <= bEnd && bStart <= aEnd;
}

/**
 * Sprints abertas cujas datas cruzam com as da sprint em edição.
 *   strong → têm projeto em comum (o mesmo projeto em duas sprints ao mesmo tempo);
 *   weak   → só as datas se cruzam.
 * Sprints encerradas não contam.
 */
export function findOverlaps(
  candidate: { id?: string; start_date: string; end_date: string; project_ids: string[] },
  sprints: TeamSprint[]
) {
  const strong: OverlapConflict[] = [];
  const weak: OverlapConflict[] = [];
  if (!candidate.start_date || !candidate.end_date || candidate.end_date < candidate.start_date) return { strong, weak };
  for (const s of sprints) {
    if (s.id === candidate.id || isSprintClosed(s)) continue;
    if (!datesOverlap(candidate.start_date, candidate.end_date, s.start_date, s.end_date)) continue;
    const shared = s.project_ids.filter((p) => candidate.project_ids.includes(p));
    (shared.length ? strong : weak).push({ sprint: s, sharedProjectIds: shared });
  }
  return { strong, weak };
}

// ------------------------------------------------------------
// Linha do tempo
// ------------------------------------------------------------

/** Situação da sprint hoje: planejada, em andamento, atrasada (passou do fim e não encerrou) ou encerrada. */
export function sprintPhase(s: Pick<TeamSprint, "start_date" | "end_date" | "status" | "finished_at">, today = new Date()) {
  if (isSprintClosed(s)) return "closed" as const;
  const t = new Date(today);
  t.setHours(0, 0, 0, 0);
  const start = parseLocalDate(s.start_date);
  const end = parseLocalDate(s.end_date);
  if (start && t < start) return "planned" as const;
  if (end && t > end) return "late" as const;
  return "running" as const;
}

export const PHASE_LABEL: Record<ReturnType<typeof sprintPhase>, string> = {
  planned: "Planejada",
  running: "Em andamento",
  late: "Prazo vencido",
  closed: "Encerrada",
};

/**
 * Posição de cada sprint numa faixa de dias (0–100%), para a linha do tempo.
 * A janela vai do início mais cedo ao fim mais tarde das sprints mostradas.
 */
export function timelineBars(sprints: TeamSprint[]) {
  const valid = sprints.filter((s) => parseLocalDate(s.start_date) && parseLocalDate(s.end_date));
  if (!valid.length) return { start: null as Date | null, end: null as Date | null, bars: [] as { sprint: TeamSprint; left: number; width: number }[] };
  const start = new Date(Math.min(...valid.map((s) => parseLocalDate(s.start_date)!.getTime())));
  const end = new Date(Math.max(...valid.map((s) => parseLocalDate(s.end_date)!.getTime())));
  const day = 86_400_000;
  const span = Math.max(1, Math.round((end.getTime() - start.getTime()) / day) + 1);
  const bars = valid.map((s) => {
    const a = Math.round((parseLocalDate(s.start_date)!.getTime() - start.getTime()) / day);
    const b = Math.round((parseLocalDate(s.end_date)!.getTime() - start.getTime()) / day) + 1;
    return { sprint: s, left: (a / span) * 100, width: Math.max(((b - a) / span) * 100, 1.5) };
  });
  return { start, end, bars };
}

/** Cor do selo de cada situação (mesmas cores da plataforma). */
export const PHASE_CLASS: Record<ReturnType<typeof sprintPhase>, string> = {
  planned: "bg-info/10 text-info border-info/30",
  running: "bg-primary/10 text-primary border-primary/30",
  late: "bg-destructive/10 text-destructive border-destructive/30",
  closed: "bg-muted text-muted-foreground border-border",
};

/** Chaves de cache que mudam quando uma sprint é criada, editada ou excluída. */
export const SPRINT_QUERY_KEYS = [
  ["team-sprints"],
  ["sprints"],
  ["sprints-all"],
  ["sprint"],
  ["sprint-projects"],
  ["sprint-detail"],
  ["open-sprints"],
  ["project-picker-sprints"],
  ["roadmap_items"],
  ["task-events"],
];

/**
 * Sobreposições que importam, agrupadas por projeto: o mesmo projeto em duas ou mais sprints
 * em andamento ou planejadas com datas que se cruzam. Sprints com prazo vencido (esquecidas
 * sem encerrar) ficam de fora: elas têm o próprio alerta.
 */
export function conflictsByProject(sprints: TeamSprint[], today = new Date()) {
  const live = sprints.filter((s) => {
    const p = sprintPhase(s, today);
    return p === "running" || p === "planned";
  });
  const byProject = new Map<string, Map<string, TeamSprint>>();
  for (const s of live) {
    for (const o of findOverlaps(s, live).strong) {
      for (const pid of o.sharedProjectIds) {
        const set = byProject.get(pid) ?? new Map<string, TeamSprint>();
        set.set(s.id, s);
        set.set(o.sprint.id, o.sprint);
        byProject.set(pid, set);
      }
    }
  }
  return [...byProject.entries()]
    .map(([projectId, set]) => ({
      projectId,
      sprints: [...set.values()].sort((a, b) => a.start_date.localeCompare(b.start_date)),
    }))
    .sort((a, b) => b.sprints.length - a.sprints.length);
}

/** Dias desde o fim da sprint (para "venceu há N dias"). */
export function daysSinceEnd(s: Pick<TeamSprint, "end_date">, today = new Date()) {
  const end = parseLocalDate(s.end_date);
  if (!end) return 0;
  const t = new Date(today);
  t.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((t.getTime() - end.getTime()) / 86_400_000));
}

/** Cor da barra de cada situação na linha do tempo. */
export const PHASE_BAR_CLASS: Record<ReturnType<typeof sprintPhase>, string> = {
  planned: "bg-info",
  running: "bg-primary",
  late: "bg-destructive/80",
  closed: "bg-muted-foreground/40",
};
