import { supabase } from "@/integrations/supabase/client";
import { differenceInCalendarMonths, format, subMonths } from "date-fns";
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
  /** Alguém decidiu manter esta sprint antiga aberta (sai da lista de revisão). */
  review_kept_at?: string | null;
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
  const query = (cols: string) => supabase.from("sprints").select(cols).order("start_date", { ascending: false });
  let { data, error } = await query(`${COLUMNS}, review_kept_at`);
  // Banco sem a migration das sprints antigas: lê sem a coluna nova.
  if (error && /review_kept_at/.test(error.message ?? "")) ({ data, error } = await query(COLUMNS));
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

// ------------------------------------------------------------
// Sprints antigas para revisar
// ------------------------------------------------------------

export const DEFAULT_STALE_MONTHS = 3;

/** Meses de prazo vencido para a sprint virar "antiga" (configuração do Admin). */
export async function fetchStaleSprintMonths() {
  const { data, error } = await supabase.from("app_settings").select("stale_sprint_months").maybeSingle();
  if (error || !data) return DEFAULT_STALE_MONTHS;
  return data.stale_sprint_months;
}

export async function updateStaleSprintMonths(months: number) {
  const { error } = await supabase.from("app_settings").update({ stale_sprint_months: months }).eq("id", true);
  if (error) throw error;
}

/** Último dia de fim de prazo que já conta como antigo (fim antes desta data). */
export function staleCutoff(months: number, today = new Date()) {
  return format(subMonths(today, months), "yyyy-MM-dd");
}

/** Sprint aberta com prazo vencido há mais de N meses e que ninguém decidiu manter. */
export function isStaleSprint(s: TeamSprint, months: number, today = new Date()) {
  return sprintPhase(s, today) === "late" && !s.review_kept_at && s.end_date < staleCutoff(months, today);
}

/** Separa as sprints com prazo vencido em recentes e antigas (para revisar). */
export function splitLateSprints(openSprints: TeamSprint[], months: number, today = new Date()) {
  const late = openSprints.filter((s) => sprintPhase(s, today) === "late");
  const stale = late.filter((s) => isStaleSprint(s, months, today)).sort((a, b) => a.end_date.localeCompare(b.end_date));
  const staleIds = new Set(stale.map((s) => s.id));
  const recent = late.filter((s) => !staleIds.has(s.id)).sort((a, b) => b.end_date.localeCompare(a.end_date));
  return { recent, stale };
}

/** "há 4 meses", "há 1 ano e 2 meses". */
export function monthsAgoLabel(endDate: string, today = new Date()) {
  const end = parseLocalDate(endDate);
  if (!end) return "";
  const m = Math.max(0, differenceInCalendarMonths(today, end));
  const years = Math.floor(m / 12);
  const rest = m % 12;
  const mm = (n: number) => `${n} ${n === 1 ? "mês" : "meses"}`;
  if (!years) return `há ${mm(m)}`;
  const yy = `${years} ${years === 1 ? "ano" : "anos"}`;
  return rest ? `há ${yy} e ${mm(rest)}` : `há ${yy}`;
}

export type OldSprintAction = "close" | "delete" | "keep";

/** Encerra, exclui ou mantém várias sprints antigas de uma vez (tudo ou nada). */
export async function reviewOldSprints(action: OldSprintAction, ids: string[], justification?: string) {
  const { data, error } = await supabase.rpc("review_old_sprints", {
    _action: action,
    _sprint_ids: ids,
    _justification: justification?.trim() || undefined,
  });
  if (error) throw error;
  return data as { action: OldSprintAction; sprints: number; to_backlog: number };
}
