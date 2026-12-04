import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { priorityLabels, statusLabels } from "@/lib/task-constants";
import { impedimentCategoryLabel } from "@/lib/impediments";
import { formatMinutes } from "@/lib/work-time";
import { parseLocalDate } from "@/lib/utils";

/** Uma movimentação de tarefa (registro que só cresce). */
export type TaskEvent = Tables<"task_events">;

export const EVENT_TYPES = [
  { value: "created", label: "Criação" },
  { value: "status", label: "Coluna" },
  { value: "sprint", label: "Sprint" },
  { value: "assignee", label: "Responsável" },
  { value: "priority", label: "Prioridade" },
  { value: "due_date", label: "Prazo" },
  { value: "title", label: "Título" },
  { value: "description", label: "Descrição" },
  { value: "minutes", label: "Tempo gasto" },
  { value: "estimate", label: "Tempo estimado" },
  { value: "project", label: "Projeto" },
  { value: "impediment_opened", label: "Impedimento" },
  { value: "impediment_resolved", label: "Impedimento resolvido" },
  { value: "deleted", label: "Exclusão" },
] as const;

export const eventTypeLabel = (t: string) => EVENT_TYPES.find((e) => e.value === t)?.label ?? t;

const minutesText = (v: string | null) => (v == null || v === "" ? "—" : formatMinutes(Number(v)));

/**
 * "De → para" de cada movimentação, em português. null quando o tipo não tem "de/para"
 * (ex.: descrição, que só diz que mudou).
 */
export function eventChange(e: Pick<TaskEvent, "event_type" | "from_value" | "to_value" | "from_label" | "to_label">) {
  switch (e.event_type) {
    case "created":
      return { from: null, to: [statusLabels[e.to_value ?? ""] ?? e.to_value, e.to_label].filter(Boolean).join(" · ") };
    case "status":
      return { from: statusLabels[e.from_value ?? ""] ?? e.from_value, to: statusLabels[e.to_value ?? ""] ?? e.to_value };
    case "priority":
      return { from: priorityLabels[e.from_value ?? ""] ?? e.from_value, to: priorityLabels[e.to_value ?? ""] ?? e.to_value };
    case "minutes":
    case "estimate":
      return { from: minutesText(e.from_value), to: minutesText(e.to_value) };
    case "title":
      return { from: e.from_value, to: e.to_value };
    case "description":
      return null;
    case "impediment_opened":
      return { from: null, to: e.to_value ? impedimentCategoryLabel(e.to_value) : null };
    case "impediment_resolved":
      return null;
    case "deleted":
      return { from: e.from_label ?? (statusLabels[e.from_value ?? ""] ?? e.from_value), to: null };
    default:
      return { from: e.from_label ?? e.from_value ?? "—", to: e.to_label ?? e.to_value ?? "—" };
  }
}

export type EventFilters = {
  projectId?: string;
  sprintId?: string;
  userId?: string;
  type?: string;
  /** Data inicial (yyyy-mm-dd, inclusive). */
  from?: string;
  /** Data final (yyyy-mm-dd, inclusive). */
  to?: string;
  itemId?: string;
};

export const EVENTS_PAGE_SIZE = 50;

/** Movimentações mais recentes primeiro, com filtros. `before` pagina pela data. */
export async function fetchTaskEvents(filters: EventFilters, before?: string) {
  let q = supabase.from("task_events").select("*").order("created_at", { ascending: false }).limit(EVENTS_PAGE_SIZE);
  if (filters.projectId) q = q.eq("project_id", filters.projectId);
  if (filters.sprintId) q = q.eq("sprint_id", filters.sprintId);
  if (filters.userId) q = q.eq("user_id", filters.userId);
  if (filters.type) q = q.eq("event_type", filters.type);
  if (filters.itemId) q = q.eq("roadmap_item_id", filters.itemId);
  if (filters.from) q = q.gte("created_at", parseLocalDate(filters.from)!.toISOString());
  if (filters.to) {
    const end = parseLocalDate(filters.to)!;
    end.setDate(end.getDate() + 1);
    q = q.lt("created_at", end.toISOString());
  }
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

/**
 * Mover para outra sprint precisa de justificativa? (A mesma regra do banco.)
 * Sempre ao sair de uma sprint; do backlog, só se a sprint de destino já começou.
 */
export function moveNeedsJustification(
  fromSprintId: string | null,
  target: { start_date: string | null } | null,
  today = new Date()
) {
  if (fromSprintId) return true;
  if (!target?.start_date) return false;
  const start = parseLocalDate(target.start_date)!;
  const t = new Date(today);
  t.setHours(0, 0, 0, 0);
  return start.getTime() <= t.getTime();
}

export const MOVE_JUSTIFICATION_MIN = 10;

export async function moveTaskToSprint(itemId: string, sprintId: string | null, justification: string) {
  const { error } = await supabase.rpc("move_task_to_sprint", {
    _item_id: itemId,
    _sprint_id: sprintId,
    _justification: justification.trim() || undefined,
  });
  if (error) throw error;
}

/** Sprints abertas de um projeto (destinos possíveis de uma tarefa). */
export async function fetchOpenSprints(projectId: string) {
  // Inclui as sprints da equipe de que o projeto participa.
  const { data, error } = await supabase
    .from("sprints")
    .select("id, title, start_date, end_date, status, finished_at, sprint_projects!inner(project_id)")
    .eq("sprint_projects.project_id", projectId)
    .neq("status", "completed")
    .is("finished_at", null)
    .order("start_date", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as { id: string; title: string; start_date: string; end_date: string; status: string; finished_at: string | null }[];
}
