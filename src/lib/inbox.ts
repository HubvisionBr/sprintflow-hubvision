import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { weekLabel } from "@/lib/planning";
import { fold } from "@/lib/transcript";

/**
 * Backlog sem projeto: atividades que ainda não têm projeto (muitas vêm do planning).
 * Todo mundo vê. Qualquer pessoa manda um item para um projeto de que participa, ou cria
 * um projeto com os itens. Só vira tarefa (com código, ex. PC-15) quando ganha projeto.
 */
export type InboxItem = Tables<"inbox_items">;

export type InboxInput = {
  title: string;
  description: string | null;
  assignee_id: string | null;
  estimated_minutes: number | null;
  priority: string;
  task_type: string | null;
};

export type ProjectOption = { id: string; name: string; user_id: string | null; project_type?: string | null; status?: string | null; is_shared?: boolean };

export async function fetchInbox() {
  const { data, error } = await supabase.from("inbox_items").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function createInboxItem(input: InboxInput, userId: string) {
  const { error } = await supabase.from("inbox_items").insert({ ...input, created_by: userId });
  if (error) throw error;
}

export async function updateInboxItem(id: string, input: InboxInput) {
  const { error } = await supabase.from("inbox_items").update(input).eq("id", id);
  if (error) throw error;
}

export async function deleteInboxItem(id: string) {
  const { error } = await supabase.from("inbox_items").delete().eq("id", id);
  if (error) throw error;
}

/** Manda os itens para um projeto, um por um. Devolve quantos foram. */
export async function moveInboxItems(itemIds: string[], projectId: string) {
  let moved = 0;
  for (const id of itemIds) {
    const { error } = await supabase.rpc("move_inbox_item_to_project", { _item_id: id, _project_id: projectId });
    if (error) {
      if (moved > 0) throw new Error(`${moved} ${moved === 1 ? "item foi" : "itens foram"} para o projeto; os outros pararam: ${error.message}`);
      throw error;
    }
    moved++;
  }
  return moved;
}

export async function createProjectFromInbox(name: string, description: string, itemIds: string[]) {
  const { data, error } = await supabase.rpc("create_project_from_inbox", { _name: name, _description: description, _item_ids: itemIds });
  if (error) throw error;
  return data as string;
}

export async function pullInboxToPlanning(itemIds: string[]) {
  const { data, error } = await supabase.rpc("pull_inbox_to_planning", { _item_ids: itemIds });
  if (error) throw error;
  return (data as number) ?? 0;
}

/**
 * Projetos para onde a pessoa pode mandar itens: Admin, todos; os outros, os de que é dona
 * ou membro. Dos projetos de apontamento (log), só entra o espaço do time (is_shared). Em ordem alfabética.
 */
export function usableProjects(projects: ProjectOption[], memberOf: Set<string>, userId: string | null, isAdmin: boolean) {
  return projects
    .filter((p) => p.project_type !== "log" || p.is_shared)
    .filter((p) => isAdmin || (!!userId && (p.user_id === userId || memberOf.has(p.id))))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Quem pode editar/excluir um item: quem criou ou Admin. */
export function canEditInbox(item: Pick<InboxItem, "created_by">, userId: string | null, isAdmin: boolean) {
  return isAdmin || (!!userId && item.created_by === userId);
}

export type InboxWho = "all" | "mine" | "none";

/** Busca (sem acento, no título, descrição e responsável) e filtro por responsável. */
export function filterInbox(
  items: InboxItem[],
  opts: { search: string; who: InboxWho; userId: string | null; nameOf: (id: string | null) => string | null }
) {
  const q = fold(opts.search.trim());
  return items.filter((i) => {
    if (opts.who === "mine" && (!opts.userId || i.assignee_id !== opts.userId)) return false;
    if (opts.who === "none" && i.assignee_id) return false;
    if (!q) return true;
    return [i.title, i.description ?? "", opts.nameOf(i.assignee_id) ?? ""].some((v) => fold(v).includes(q));
  });
}

/** De onde veio: "Pedido do gestor", "Veio do planning 07/12 a 11/12" ou "Anotado por Jean". */
export function inboxOrigin(item: Pick<InboxItem, "source" | "planning_week" | "created_by"> & { manager_ask?: string | null }, nameOf: (id: string | null) => string | null) {
  if (item.manager_ask === "next" && item.source === "manual") return "Pedido do gestor para o próximo planning";
  if (item.manager_ask) return "Pedido do gestor";
  if (item.source === "planning" && item.planning_week) return `Veio do planning ${weekLabel(item.planning_week)}`;
  return `Anotado por ${nameOf(item.created_by) ?? "alguém"}`;
}
