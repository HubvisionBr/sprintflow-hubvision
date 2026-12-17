import { addDays, format, startOfWeek } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import type { Tables, TablesUpdate } from "@/integrations/supabase/types";
import { parseLocalDate } from "@/lib/utils";
import { rangeCapacityMinutes, datesBetween, isoWeekdayOf, DEFAULT_CAPACITY, type WorkCapacity } from "@/lib/work-capacity";
import { taskKey } from "@/lib/task-key";
import type { SimilarTask } from "@/lib/similar";

/**
 * Planning semanal: o Admin monta as atividades da semana (rascunhos), decide as pendências
 * da semana anterior, confere a carga de cada pessoa e finaliza. Finalizar cria a sprint da
 * semana, as tarefas e avisa as pessoas (tudo no banco, em finalize_planning).
 */
export type Planning = Tables<"weekly_plannings">;
export type PlanningDraft = Tables<"planning_drafts">;
export type CapacityAdjustment = Tables<"planning_capacity">;
export type DraftKind = "new" | "existing" | "carryover";

export const PLANNING_STATUS_LABEL: Record<string, string> = {
  preparing: "Em preparação",
  active: "Em andamento",
  closed: "Fechada",
};

export const PLANNING_STATUS_CLASS: Record<string, string> = {
  preparing: "bg-info/10 text-info border-info/30",
  active: "bg-primary/10 text-primary border-primary/30",
  closed: "bg-muted text-muted-foreground border-border",
};

export const DRAFT_KIND_LABEL: Record<DraftKind, string> = {
  new: "Nova",
  existing: "Do backlog",
  carryover: "Semana anterior",
};

// ------------------------------------------------------------
// Semanas
// ------------------------------------------------------------

const iso = (d: Date) => format(d, "yyyy-MM-dd");

/** Segunda-feira da semana de uma data. */
export function mondayOf(d: Date) {
  return startOfWeek(d, { weekStartsOn: 1 });
}

/** "07/12 a 11/12" (semana de segunda a sexta a partir do início; para um planning, use planningLabel). */
export function weekLabel(weekStart: string) {
  const start = parseLocalDate(weekStart);
  if (!start) return weekStart;
  return `${format(start, "dd/MM")} a ${format(addDays(start, 4), "dd/MM")}`;
}

/** "08/12 a 19/12": as datas reais do planning (pode durar mais ou menos que uma semana). */
export function planningLabel(start: string, end: string | null | undefined) {
  if (!end) return weekLabel(start);
  const a = parseLocalDate(start);
  const b = parseLocalDate(end);
  if (!a || !b) return `${start} a ${end}`;
  return `${format(a, "dd/MM")} a ${format(b, "dd/MM")}`;
}

const DAY_NAMES = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/**
 * Dias de trabalho entre duas datas (inclusive), com a data de cada um: "Seg 08/12".
 * Por padrão, segunda a sexta; passe os dias da jornada (ISO) para incluir sábado/domingo.
 */
export function workDaysBetween(start: string, end: string, workDays: number[] = DEFAULT_CAPACITY.work_days) {
  const work = new Set(workDays);
  return datesBetween(start, end)
    .map((date) => {
      const iso = isoWeekdayOf(date);
      return { date, iso, name: DAY_NAMES[iso % 7], label: `${date.slice(8, 10)}/${date.slice(5, 7)}` };
    })
    .filter((d) => work.has(d.iso));
}

/** Feriados por data, para mostrar: ["seg 08/12", "qui 25/12"] (em ordem). */
export function daysOffLabels(dates: string[] | null | undefined) {
  return [...new Set(dates ?? [])].sort().map((date) => `${DAY_NAMES[isoWeekdayOf(date) % 7].toLowerCase()} ${date.slice(8, 10)}/${date.slice(5, 7)}`);
}

/** Marca ou desmarca uma data na lista (sempre em ordem). */
export function toggleDate(list: string[], date: string) {
  return list.includes(date) ? list.filter((d) => d !== date) : [...list, date].sort();
}

/** Dias úteis (seg a sex) do intervalo, sem os feriados. */
export function countWorkDays(start: string, end: string, daysOffDates: string[] = []) {
  const off = new Set(daysOffDates);
  return workDaysBetween(start, end).filter((d) => !off.has(d.date)).length;
}

/** "2026-12-08" + n dias, sem fuso. */
export function addDaysIso(date: string, n: number) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Dias corridos do planning (início e fim contam). */
export function planningLength(start: string, end: string) {
  const [y1, m1, d1] = start.split("-").map(Number);
  const [y2, m2, d2] = end.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000) + 1;
}

/** Duração máxima de um planning (6 semanas), igual à regra do banco. */
export const MAX_PLANNING_DAYS = 42;

/** O planning (outro que não exceptId) que cobre algum dia de start..end, se houver. */
export function findOverlap<T extends Pick<Planning, "id" | "week_start" | "week_end">>(
  plannings: T[],
  start: string,
  end: string,
  exceptId?: string
): T | null {
  return plannings.find((p) => p.id !== exceptId && p.week_start <= end && p.week_end >= start) ?? null;
}

/** Uma duração rápida a partir do início: n semanas, sem terminar no fim de semana. */
export function endAfterWeeks(start: string, weeks: number) {
  let end = addDaysIso(start, weeks * 7 - 1);
  while (isoWeekdayOf(end) > 5 && end > start) end = addDaysIso(end, -1);
  return end;
}

export type NeighborFix<T> = { planning: T; start: string; end: string };

/**
 * Como cada planning que cruza com start..end fica para abrir espaço: termina na véspera ou
 * começa no dia seguinte. null = algum ficaria sem nenhum dia (não dá para ajustar sozinho).
 * Mesma regra de set_planning_dates(_adjust_neighbors).
 */
export function fitNeighbors<T extends Pick<Planning, "id" | "week_start" | "week_end">>(
  plannings: T[],
  start: string,
  end: string,
  exceptId?: string
): NeighborFix<T>[] | null {
  const fixes: NeighborFix<T>[] = [];
  for (const p of plannings) {
    if (p.id === exceptId || p.week_start > end || p.week_end < start) continue;
    if (p.week_start < start) fixes.push({ planning: p, start: p.week_start, end: addDaysIso(start, -1) });
    else if (p.week_end > end) fixes.push({ planning: p, start: addDaysIso(end, 1), end: p.week_end });
    else return null;
  }
  return fixes.sort((a, b) => a.start.localeCompare(b.start));
}

/** O que a carga precisa saber do planning: o intervalo e os feriados (datas). */
export type PlanningPeriod = Pick<Planning, "week_start" | "week_end" | "days_off_dates">;

/**
 * A semana atual só pode ser planejada na segunda e na terça (reunião no começo da semana).
 * Do meio da semana em diante, o planning é sempre de uma semana seguinte.
 */
export function canPlanThisWeek(today = new Date()) {
  return today.getDay() === 1 || today.getDay() === 2;
}

/** Semanas que dá para planejar: esta (só seg/ter) e as próximas. */
export function upcomingWeeks(today = new Date(), count = 4) {
  const thisMonday = mondayOf(today);
  const first = canPlanThisWeek(today) ? thisMonday : addDays(thisMonday, 7);
  return Array.from({ length: count }, (_, i) => {
    const start = addDays(first, i * 7);
    const ahead = Math.round((start.getTime() - thisMonday.getTime()) / (7 * 86_400_000));
    return {
      start: iso(start),
      label: weekLabel(iso(start)),
      hint: ahead === 0 ? "Esta semana" : ahead === 1 ? "Próxima semana" : `Daqui a ${ahead} semanas`,
    };
  });
}

/** Segunda a sexta da semana, com a data de cada dia. */
export function workWeekDays(weekStart: string) {
  const start = parseLocalDate(weekStart)!;
  const names = ["Seg", "Ter", "Qua", "Qui", "Sex"];
  return names.map((name, i) => ({ iso: i + 1, name, date: format(addDays(start, i), "dd/MM") }));
}

// ------------------------------------------------------------
// Leitura e escrita
// ------------------------------------------------------------

export async function fetchPlannings() {
  const { data, error } = await supabase.from("weekly_plannings").select("*").order("week_start", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function fetchDrafts(planningId: string) {
  const { data, error } = await supabase
    .from("planning_drafts")
    .select("*")
    .eq("planning_id", planningId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function fetchCapacityAdjustments(planningId: string) {
  const { data, error } = await supabase.from("planning_capacity").select("*").eq("planning_id", planningId);
  if (error) throw error;
  return data ?? [];
}

export async function startPlanning(weekStart: string, weekEnd: string, daysOffDates: string[]) {
  const { data, error } = await supabase.rpc("start_planning", {
    _week_start: weekStart,
    _week_end: weekEnd,
    _days_off_dates: daysOffDates,
  });
  if (error) throw friendlyPlanningError(error);
  return data as string;
}

/**
 * Erro do banco: as funções do planning já mandam o texto em português (código 23514), que o
 * notifyError mostra como veio. Banco sem a migration nova: avisa o que falta.
 */
export function friendlyPlanningError<E extends { code?: string; message?: string }>(error: E): E | Error {
  if (error.code === "PGRST202" || /function .* does not exist/i.test(error.message ?? "")) {
    return new Error("O banco ainda não tem a atualização das datas do planning (migration 20261226000000_planning_datas).");
  }
  return error;
}

/** Admin: muda o início e o fim de qualquer planning (em preparação, em andamento ou fechado). */
export async function setPlanningDates(planningId: string, start: string, end: string, adjustNeighbors = false) {
  if (!start || !end) throw new Error("Informe o início e o fim do planning.");
  if (end < start) throw new Error("O fim do planning não pode ser antes do início.");
  const { data, error } = await supabase.rpc("set_planning_dates", {
    _planning_id: planningId,
    _start: start,
    _end: end,
    ...(adjustNeighbors ? { _adjust_neighbors: true } : {}),
  });
  if (error && adjustNeighbors && error.code === "PGRST202") {
    throw new Error("O banco ainda não ajusta o planning vizinho sozinho (migration 20270106000000_gestor).");
  }
  if (error) throw friendlyPlanningError(error);
  return data as Planning;
}

/** Troca a semana de um planning em preparação (as atividades ficam). */
export async function movePlanningWeek(planningId: string, weekStart: string) {
  const { error } = await supabase.rpc("move_planning_week", { _planning_id: planningId, _week_start: weekStart });
  if (error) throw friendlyPlanningError(error);
}

/** Manda atividades novas do planning para o Backlog sem projeto. */
export async function sendDraftsToInbox(draftIds: string[]) {
  const { data, error } = await supabase.rpc("send_drafts_to_inbox", { _draft_ids: draftIds });
  if (error) throw error;
  return (data as number) ?? 0;
}

// ------------------------------------------------------------
// Participantes
// ------------------------------------------------------------

/** O banco já guarda os participantes? (migration 20270113000000_participantes_do_planning) */
export const supportsParticipants = (p: Planning | null | undefined) => p?.participants !== undefined;

/** Quem participa do planning; null = ninguém escolheu ainda e vale o time todo. */
export const participantsOf = (p: Pick<Planning, "participants">) => (p.participants?.length ? new Set(p.participants) : null);

/** Pessoas que podem receber atividade do planning: ativas e, se houver escolha, só os participantes. */
export function planningPeople<T extends { id: string; is_active?: boolean }>(profiles: Iterable<T>, participants: Set<string> | null) {
  return [...profiles].filter((p) => p.is_active !== false && (!participants || participants.has(p.id)));
}

/** Sugestão para um planning novo: os do anterior que têm participantes; sem nenhum, todo mundo ativo. */
export function suggestedParticipants(plannings: Planning[], profiles: { id: string; is_active?: boolean }[], before?: string) {
  const active = planningPeople(profiles, null).map((p) => p.id);
  const last = plannings
    .filter((p) => p.participants?.length && (!before || p.week_start < before))
    .sort((a, b) => b.week_start.localeCompare(a.week_start))[0];
  const ids = active.filter((id) => last?.participants?.includes(id));
  return ids.length ? ids : active;
}

/** Horas do planning: a soma das horas de cada participante (jornada x dias úteis, menos folgas). */
export function participantsMinutes(
  ids: Iterable<string>,
  capacities: Map<string, WorkCapacity>,
  period: PlanningPeriod,
  adjustments: Map<string, number>
) {
  let total = 0;
  for (const id of ids) total += availableMinutes(id, capacities, period, adjustments).minutes;
  return total;
}

/** Atividades em aberto do planning, por pessoa. */
export async function fetchOpenWork(planningId: string) {
  const { data, error } = await supabase.rpc("planning_open_work", { _planning_id: planningId });
  if (error) throw error;
  return new Map((data ?? []).filter((r) => r.user_id).map((r) => [r.user_id as string, r.items]));
}

/** Grava quem participa e passa as atividades em aberto de quem saiu (null = deixar a definir). */
export async function setPlanningParticipants(planningId: string, userIds: string[], reassign: Record<string, string | null> = {}) {
  const { error } = await supabase.rpc("set_planning_participants", {
    _planning_id: planningId,
    _user_ids: userIds,
    _reassign: reassign,
  });
  if (error) throw error;
}

export async function updatePlanning(id: string, patch: { days_off_dates?: string[]; notes?: string | null; agenda?: string[] }) {
  const { error } = await supabase.from("weekly_plannings").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deletePlanning(id: string) {
  const { error } = await supabase.from("weekly_plannings").delete().eq("id", id);
  if (error) throw error;
}

export async function syncCarryover(planningId: string) {
  const { data, error } = await supabase.rpc("sync_planning_carryover", { _planning_id: planningId });
  if (error) throw error;
  return (data as number) ?? 0;
}

export type FinalizeResult = {
  sprint_id: string;
  created: number;
  pulled: number;
  carried: number;
  to_backlog: number;
  people: number;
  /** Entradas em projetos (responsável que não era da equipe). */
  joined?: number;
};

export async function finalizePlanning(planningId: string) {
  const { data, error } = await supabase.rpc("finalize_planning", { _planning_id: planningId });
  if (error) throw error;
  return data as unknown as FinalizeResult;
}

export type DraftInput = {
  title: string;
  description: string | null;
  project_id: string | null;
  assignee_id: string | null;
  estimated_minutes: number | null;
  priority: string;
  task_type: string | null;
};

export async function createDraft(planningId: string, input: DraftInput) {
  const { error } = await supabase.from("planning_drafts").insert({ planning_id: planningId, kind: "new", ...input });
  if (error) throw error;
}

export async function updateDraft(id: string, patch: Partial<DraftInput> & { decision?: string; review_status?: string }) {
  const { error } = await supabase.from("planning_drafts").update(patch).eq("id", id);
  if (error) throw error;
}

export async function updateDrafts(ids: string[], patch: { decision: string }) {
  if (!ids.length) return;
  const { error } = await supabase.from("planning_drafts").update(patch).in("id", ids);
  if (error) throw error;
}

export async function deleteDraft(id: string) {
  const { error } = await supabase.from("planning_drafts").delete().eq("id", id);
  if (error) throw error;
}

export async function deleteDrafts(ids: string[]) {
  if (!ids.length) return;
  const { error } = await supabase.from("planning_drafts").delete().in("id", ids);
  if (error) throw error;
}

/** Desfazer uma exclusão: põe as atividades de volta como estavam (mesmo id). */
export async function restoreDrafts(drafts: PlanningDraft[]) {
  if (!drafts.length) return;
  const { error } = await supabase.from("planning_drafts").insert(drafts);
  if (error) throw error;
}

/** Várias atualizações (já agrupadas: as iguais vão juntas numa chamada só). */
export async function applyDraftBatches(batches: { ids: string[]; patch: TablesUpdate<"planning_drafts"> }[]) {
  for (const b of batches) {
    const { error } = await supabase.from("planning_drafts").update(b.patch).in("id", b.ids);
    if (error) throw error;
  }
}

export type BacklogTask = Pick<
  Tables<"roadmap_items">,
  "id" | "title" | "description" | "project_id" | "assignee_id" | "estimated_minutes" | "priority" | "task_type" | "task_number" | "status"
>;

/** Tarefas abertas no backlog do projeto (sem sprint), para puxar para a semana. */
export async function fetchProjectBacklog(projectId: string) {
  const { data, error } = await supabase
    .from("roadmap_items")
    .select("id, title, description, project_id, assignee_id, estimated_minutes, priority, task_type, task_number, status")
    .eq("project_id", projectId)
    .is("sprint_id", null)
    .neq("status", "done")
    .order("task_number", { ascending: true });
  if (error) throw error;
  return (data ?? []) as BacklogTask[];
}

/**
 * Tarefas abertas que uma atividade nova pode repetir: no backlog (sem sprint) ou numa sprint
 * ainda aberta, com o código ("SF-12"). Para a mesa apontar as parecidas.
 */
export async function fetchOpenTasks(): Promise<SimilarTask[]> {
  const [tasksRes, sprintsRes, projectsRes] = await Promise.all([
    supabase.from("roadmap_items").select("id, title, project_id, task_number, sprint_id").neq("status", "done").limit(3000),
    supabase.from("sprints").select("id, title, status").neq("status", "completed"),
    supabase.from("projects").select("id, task_prefix"),
  ]);
  if (tasksRes.error) throw tasksRes.error;
  if (sprintsRes.error) throw sprintsRes.error;
  if (projectsRes.error) throw projectsRes.error;
  const openSprints = new Map((sprintsRes.data ?? []).map((s) => [s.id, s.title]));
  const prefix = new Map((projectsRes.data ?? []).map((p) => [p.id, p.task_prefix]));
  return (tasksRes.data ?? [])
    .filter((t) => !t.sprint_id || openSprints.has(t.sprint_id))
    .map((t) => ({
      id: t.id,
      title: t.title,
      project_id: t.project_id,
      task_number: t.task_number,
      key: taskKey(t.project_id ? prefix.get(t.project_id) : null, t.task_number),
      where: t.sprint_id ? ("sprint" as const) : ("backlog" as const),
      sprintTitle: t.sprint_id ? openSprints.get(t.sprint_id) ?? null : null,
    }));
}

/**
 * "Usar a existente": a atividade nova vira a tarefa do backlog (puxada para a semana).
 * Fica com o título e o projeto da tarefa; responsável e tempo escolhidos aqui valem (se
 * vazios, os da tarefa). Se a tarefa já está no planning, só apaga a atividade repetida.
 */
export async function linkExistingTask(draft: PlanningDraft, task: Pick<BacklogTask, "id">) {
  const { data: t, error } = await supabase
    .from("roadmap_items")
    .select("id, title, description, project_id, assignee_id, estimated_minutes, priority, task_type, sprint_id, status")
    .eq("id", task.id)
    .maybeSingle();
  if (error) throw error;
  if (!t) throw new Error("Essa tarefa não existe mais.");
  if (t.sprint_id || t.status === "done") throw new Error("Essa tarefa já saiu do backlog (entrou numa sprint ou foi concluída).");
  const { data: already, error: aErr } = await supabase
    .from("planning_drafts")
    .select("id")
    .eq("planning_id", draft.planning_id)
    .eq("task_id", t.id)
    .maybeSingle();
  if (aErr) throw aErr;
  if (already) {
    await deleteDraft(draft.id);
    return "removed" as const;
  }
  const { error: uErr } = await supabase
    .from("planning_drafts")
    .update({
      kind: "existing",
      task_id: t.id,
      title: t.title,
      description: t.description,
      project_id: t.project_id,
      assignee_id: draft.assignee_id ?? t.assignee_id,
      estimated_minutes: draft.estimated_minutes ?? t.estimated_minutes,
      priority: ["low", "medium", "high", "critical"].includes(t.priority) ? t.priority : draft.priority,
      task_type: t.task_type ?? draft.task_type,
      ...(draft.source === "ai" ? { review_status: "confirmed" } : {}),
    })
    .eq("id", draft.id);
  if (uErr) throw uErr;
  return "linked" as const;
}

/** "É outra": a mesa não aponta mais essa tarefa (ou atividade) como parecida. */
export async function ignoreSimilar(draft: Pick<PlanningDraft, "id" | "similar_ignored">, otherId: string) {
  const list = [...new Set([...(draft.similar_ignored ?? []), otherId])];
  const { error } = await supabase.from("planning_drafts").update({ similar_ignored: list }).eq("id", draft.id);
  if (error) throw error;
}

/** Pedidos do gestor guardados para o próximo planning: com projeto (tarefas) e sem (inbox). */
export async function fetchWaitingRequests() {
  const [tasks, inbox] = await Promise.all([
    supabase
      .from("roadmap_items")
      .select("id, title, description, project_id, assignee_id, estimated_minutes, priority, task_type, task_number, status")
      .eq("manager_ask", "next")
      .is("sprint_id", null)
      .is("plan_origin", null)
      .neq("status", "done")
      .order("created_at"),
    supabase.from("inbox_items").select("id, title").eq("manager_ask", "next").eq("source", "manual").order("created_at"),
  ]);
  if (tasks.error) throw tasks.error;
  if (inbox.error) throw inbox.error;
  return { tasks: (tasks.data ?? []) as BacklogTask[], inbox: inbox.data ?? [] };
}

export async function addBacklogTasks(planningId: string, tasks: BacklogTask[]) {
  if (!tasks.length) return;
  const rows = tasks.map((t) => ({
    planning_id: planningId,
    kind: "existing",
    task_id: t.id,
    title: t.title,
    description: t.description,
    project_id: t.project_id,
    assignee_id: t.assignee_id,
    estimated_minutes: t.estimated_minutes,
    priority: ["low", "medium", "high", "critical"].includes(t.priority) ? t.priority : "medium",
    task_type: t.task_type,
  }));
  const { error } = await supabase.from("planning_drafts").insert(rows);
  if (error) throw error;
}

/** Horas de alguém só nesta semana; null volta para a jornada do perfil. */
export async function setCapacityAdjustment(planningId: string, userId: string, minutes: number | null) {
  if (minutes == null) {
    const { error } = await supabase.from("planning_capacity").delete().eq("planning_id", planningId).eq("user_id", userId);
    if (error) throw error;
    return;
  }
  const { error } = await supabase
    .from("planning_capacity")
    .upsert({ planning_id: planningId, user_id: userId, available_minutes: minutes }, { onConflict: "planning_id,user_id" });
  if (error) throw error;
}

/** Tarefas da sprint de cada planning, para o histórico (% concluído, não planejadas). */
export async function fetchPlanningStats(sprintIds: string[]) {
  const map = new Map<string, { total: number; done: number; unplanned: number }>();
  if (!sprintIds.length) return map;
  const { data, error } = await supabase
    .from("roadmap_items")
    .select("sprint_id, status, added_after_sprint_start")
    .in("sprint_id", sprintIds);
  if (error) throw error;
  for (const t of data ?? []) {
    const e = map.get(t.sprint_id!) ?? { total: 0, done: 0, unplanned: 0 };
    e.total++;
    if (t.status === "done") e.done++;
    if (t.added_after_sprint_start) e.unplanned++;
    map.set(t.sprint_id!, e);
  }
  return map;
}

// ------------------------------------------------------------
// Regras da tela (sem banco: testáveis)
// ------------------------------------------------------------

/** Responsável que não está entre os participantes do planning. */
export const OUTSIDE_PLANNING = "Responsável fora do planning";

/** O rascunho entra na semana? (pendência mandada para o backlog não entra) */
export const isIncluded = (d: Pick<PlanningDraft, "decision">) => d.decision !== "backlog";

/**
 * O que falta para o rascunho poder virar tarefa. Vazio = pronto.
 * Responsável fora do projeto NÃO é problema: ele entra no projeto ao finalizar.
 */
export function draftIssues(
  d: Pick<PlanningDraft, "title" | "project_id" | "assignee_id" | "decision"> & Partial<Pick<PlanningDraft, "source" | "review_status">>,
  _membersByProject?: Map<string, Set<string>>,
  /** Participantes do planning (null = vale o time todo). */
  participants?: Set<string> | null
) {
  if (!isIncluded(d)) return [];
  const issues: string[] = [];
  if (d.source === "ai" && d.review_status === "pending") issues.push("A revisar");
  if (d.title.trim().length < 2) issues.push("Sem título");
  if (!d.project_id) issues.push("Sem projeto");
  if (!d.assignee_id) issues.push("Sem responsável");
  else if (participants && !participants.has(d.assignee_id)) issues.push(OUTSIDE_PLANNING);
  return issues;
}

/** O responsável ainda não participa do projeto (vai entrar ao finalizar)? */
export function joinsProject(
  d: Pick<PlanningDraft, "project_id" | "assignee_id" | "decision">,
  membersByProject: Map<string, Set<string>>
) {
  return isIncluded(d) && !!d.project_id && !!d.assignee_id && !membersByProject.get(d.project_id)?.has(d.assignee_id);
}

/** Quem entra em qual projeto ao finalizar (sem repetir pessoa + projeto). */
export function projectJoins(
  drafts: Pick<PlanningDraft, "project_id" | "assignee_id" | "decision">[],
  membersByProject: Map<string, Set<string>>
) {
  const seen = new Set<string>();
  const out: { userId: string; projectId: string }[] = [];
  for (const d of drafts) {
    if (!joinsProject(d, membersByProject)) continue;
    const key = `${d.assignee_id}|${d.project_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ userId: d.assignee_id!, projectId: d.project_id! });
  }
  return out;
}

export type PersonLoad = {
  userId: string;
  count: number;
  /** Minutos estimados das atividades da pessoa. */
  minutes: number;
  /** Atividades sem tempo estimado (não entram na soma). */
  withoutEstimate: number;
  /** Minutos disponíveis na semana. */
  available: number;
  /** Veio de um ajuste só desta semana. */
  adjusted: boolean;
  pct: number;
  tone: LoadTone;
};

export type LoadTone = "ok" | "warn" | "over" | "empty";

/** Verde até 80%, amarelo até 100%, vermelho acima. */
export function loadTone(minutes: number, available: number): LoadTone {
  if (available <= 0) return minutes > 0 ? "over" : "empty";
  const pct = minutes / available;
  if (pct > 1) return "over";
  if (pct > 0.8) return "warn";
  return "ok";
}

/** Horas da pessoa no planning: ajuste deste planning, ou jornada do perfil nos dias do intervalo menos feriados. */
export function availableMinutes(
  userId: string,
  capacities: Map<string, WorkCapacity>,
  period: PlanningPeriod,
  adjustments: Map<string, number>
) {
  const adj = adjustments.get(userId);
  if (adj != null) return { minutes: adj, adjusted: true };
  return { minutes: normalMinutes(capacities.get(userId) ?? DEFAULT_CAPACITY, period), adjusted: false };
}

/** Horas normais da jornada no intervalo do planning (sem ajuste). */
export function normalMinutes(c: WorkCapacity, period: PlanningPeriod) {
  return rangeCapacityMinutes(c, period.week_start, period.week_end, period.days_off_dates ?? []);
}

/** Carga de cada pessoa com atividade na semana (mais quem foi pedido em `people`). */
export function computeLoads(
  drafts: Pick<PlanningDraft, "assignee_id" | "estimated_minutes" | "decision">[],
  capacities: Map<string, WorkCapacity>,
  period: PlanningPeriod,
  adjustments: Map<string, number>,
  people: string[] = []
) {
  const by = new Map<string, { count: number; minutes: number; withoutEstimate: number }>();
  for (const id of people) by.set(id, { count: 0, minutes: 0, withoutEstimate: 0 });
  for (const d of drafts) {
    if (!isIncluded(d) || !d.assignee_id) continue;
    const e = by.get(d.assignee_id) ?? { count: 0, minutes: 0, withoutEstimate: 0 };
    e.count++;
    if (d.estimated_minutes != null) e.minutes += d.estimated_minutes;
    else e.withoutEstimate++;
    by.set(d.assignee_id, e);
  }
  const loads: PersonLoad[] = [];
  for (const [userId, e] of by) {
    const { minutes: available, adjusted } = availableMinutes(userId, capacities, period, adjustments);
    loads.push({
      userId,
      ...e,
      available,
      adjusted,
      pct: available > 0 ? Math.round((e.minutes / available) * 100) : e.minutes > 0 ? 999 : 0,
      tone: loadTone(e.minutes, available),
    });
  }
  return loads;
}

export const LOAD_BAR_CLASS: Record<LoadTone, string> = {
  ok: "bg-success",
  warn: "bg-warning",
  over: "bg-destructive",
  empty: "bg-muted-foreground/30",
};

export const LOAD_TEXT_CLASS: Record<LoadTone, string> = {
  ok: "text-success",
  warn: "text-warning",
  over: "text-destructive",
  empty: "text-muted-foreground",
};

/** Chaves de cache do planning. */
export const PLANNING_QUERY_KEYS = [["plannings"], ["planning-drafts"], ["planning-capacity"], ["planning-open-work"], ["planning-stats"]];
