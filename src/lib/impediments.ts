import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

/** Impedimento de uma tarefa (aberto quando resolved_at é null). */
export type Impediment = Tables<"task_impediments">;

export const IMPEDIMENT_CATEGORIES = [
  { value: "person", label: "Dependo de outra pessoa" },
  { value: "task", label: "Dependo de outra tarefa" },
  { value: "study", label: "Preciso estudar ou pesquisar" },
  { value: "external", label: "Aguardando cliente ou terceiro" },
  { value: "technical", label: "Problema técnico ou de ambiente" },
  { value: "other", label: "Outro motivo" },
] as const;

export type ImpedimentCategory = (typeof IMPEDIMENT_CATEGORIES)[number]["value"];

export const impedimentCategoryLabel = (value: string) =>
  IMPEDIMENT_CATEGORIES.find((c) => c.value === value)?.label ?? "Outro motivo";

/** Mínimo de caracteres da justificativa (o banco confere o mesmo). */
export const JUSTIFICATION_MIN = 10;
export const JUSTIFICATION_MAX = 1000;

/** Dias inteiros desde que a tarefa foi impedida (0 = hoje). */
export function blockedDays(createdAt: string, now = new Date()) {
  return Math.max(0, Math.floor((now.getTime() - new Date(createdAt).getTime()) / 86_400_000));
}

/** "Impedida hoje", "Impedida há 1 dia", "Impedida há 3 dias". */
export function blockedForLabel(createdAt: string, now = new Date()) {
  const d = blockedDays(createdAt, now);
  if (d === 0) return "Impedida hoje";
  return `Impedida há ${d} ${d === 1 ? "dia" : "dias"}`;
}

/** Impedimentos abertos de um projeto, por tarefa. */
export async function fetchOpenImpedimentsByProject(projectId: string) {
  const { data, error } = await supabase
    .from("task_impediments")
    .select("*")
    .eq("project_id", projectId)
    .is("resolved_at", null);
  if (error) throw error;
  return new Map((data ?? []).map((i) => [i.roadmap_item_id, i]));
}

/** Impedimentos abertos de uma lista de tarefas (em lotes, por causa do tamanho da URL). */
export async function fetchOpenImpedimentsByItems(itemIds: string[]) {
  const map = new Map<string, Impediment>();
  for (let i = 0; i < itemIds.length; i += 150) {
    const { data, error } = await supabase
      .from("task_impediments")
      .select("*")
      .in("roadmap_item_id", itemIds.slice(i, i + 150))
      .is("resolved_at", null);
    if (error) throw error;
    for (const imp of data ?? []) map.set(imp.roadmap_item_id, imp);
  }
  return map;
}

/** Histórico completo de impedimentos de uma tarefa, do mais recente ao mais antigo. */
export async function fetchImpedimentHistory(itemId: string) {
  const { data, error } = await supabase
    .from("task_impediments")
    .select("*")
    .eq("roadmap_item_id", itemId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Demanda opcional criada junto com o impedimento (vai para o backlog do projeto). */
export type DemandDraft = { assigneeId: string; title: string };

/** Título sugerido para a demanda de destravar uma tarefa (o banco limita a 160 caracteres). */
export const defaultDemandTitle = (taskTitle: string) => `Destravar: ${taskTitle}`.slice(0, 160);

/** O que a janela de impedimento envia. */
export type BlockPayload = {
  category: ImpedimentCategory;
  justification: string;
  /** Demanda nova no backlog (responsável + título). */
  demand?: DemandDraft | null;
  /** "Dependo de outra pessoa": quem. */
  blockingUserId?: string | null;
  /** "Dependo de outra tarefa": tarefa que já existe no projeto. */
  linkedTaskId?: string | null;
};

export async function blockTask(itemId: string, data: BlockPayload) {
  const { error } = await supabase.rpc("block_roadmap_item", {
    _item_id: itemId,
    _category: data.category,
    _justification: data.justification.trim(),
    _demand_assignee_id: data.demand?.assigneeId,
    _demand_title: data.demand?.title.trim() || undefined,
    _blocking_user_id: data.blockingUserId || undefined,
    _linked_task_id: data.linkedTaskId || undefined,
  });
  if (error) throw error;
}

/** Tarefas do projeto que ainda não foram concluídas (para ligar a um impedimento). */
export async function fetchLinkableTasks(projectId: string) {
  const { data, error } = await supabase
    .from("roadmap_items")
    .select("id, title, status")
    .eq("project_id", projectId)
    .neq("status", "done")
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) throw error;
  return data ?? [];
}

/** Cria a demanda de um impedimento que já está aberto. Devolve o id da demanda. */
export async function createImpedimentDemand(itemId: string, demand: DemandDraft) {
  const { data, error } = await supabase.rpc("create_impediment_demand", {
    _item_id: itemId,
    _assignee_id: demand.assigneeId,
    _title: demand.title.trim() || undefined,
  });
  if (error) throw error;
  return data as string;
}

/** Resumo de uma tarefa para os links entre tarefa impedida e demanda. */
export type LinkedTask = {
  id: string;
  title: string;
  status: string;
  assignee_id: string | null;
  task_number: number | null;
};

export async function fetchLinkedTasks(ids: string[]) {
  const map = new Map<string, LinkedTask>();
  const unique = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 150) {
    const { data, error } = await supabase
      .from("roadmap_items")
      .select("id, title, status, assignee_id, task_number")
      .in("id", unique.slice(i, i + 150));
    if (error) throw error;
    for (const t of data ?? []) map.set(t.id, t as LinkedTask);
  }
  return map;
}

/** Impedimentos que esta tarefa (como demanda) destrava ou já destravou, com a tarefa de cada um. */
export async function fetchUnblockedByDemand(demandId: string) {
  const { data, error } = await supabase
    .from("task_impediments")
    .select("*")
    .eq("demand_task_id", demandId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const imps = data ?? [];
  const tasks = await fetchLinkedTasks(imps.map((i) => i.roadmap_item_id));
  return imps.map((imp) => ({ impediment: imp, task: tasks.get(imp.roadmap_item_id) ?? null }));
}

/**
 * Resolve o impedimento aberto. Sem `toStatus`, a tarefa volta para a coluna de onde saiu.
 * Para ir direto a Concluído, informe os minutos gastos.
 */
export async function resolveTaskImpediment(
  itemId: string,
  opts: { note?: string; toStatus?: string; actualMinutes?: number } = {}
) {
  const { data, error } = await supabase.rpc("resolve_roadmap_item_impediment", {
    _item_id: itemId,
    _note: opts.note?.trim() || undefined,
    _to_status: opts.toStatus,
    _actual_minutes: opts.actualMinutes,
  });
  if (error) throw error;
  return data as string;
}

/** Chaves de cache que mudam quando um impedimento é aberto ou resolvido. */
export const IMPEDIMENT_QUERY_PREFIXES = [
  ["impediments-open"],
  ["impediment-history"],
  ["roadmap_items"],
  ["log-entries"],
  ["my-tasks"],
  ["my-pending-tasks"],
  ["project_tasks"],
  ["sprint_tasks_summary"],
  ["task-meta"],
  ["impediment-demands"],
  ["unblocked-by-demand"],
  ["block-task-options"],
  ["notifications"],
  ["task-events"],
] as const;

/** Motivo para o cartão: "Dependo de outra pessoa (Ana)" quando há pessoa citada. */
export function impedimentReasonLabel(imp: Impediment, names: Map<string, string>) {
  const base = impedimentCategoryLabel(imp.category);
  const who = imp.blocking_user_id ? names.get(imp.blocking_user_id)?.split("@")[0] : null;
  return who ? `${base} (${who})` : base;
}
