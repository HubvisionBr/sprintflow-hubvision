import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

/** Aviso do sino. Criado só pelo banco (impedimentos, demandas, destravamentos). */
export type AppNotification = Tables<"notifications">;

/** De quanto em quanto tempo o sino confere se há avisos novos. */
export const NOTIFICATIONS_POLL_MS = 60_000;

export async function fetchNotifications(limit = 30) {
  const { data, error } = await supabase
    .from("notifications")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}

export async function markNotificationRead(id: string) {
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .is("read_at", null);
  if (error) throw error;
}

/** Destino atual de um aviso (a tarefa ou o item sem projeto), lido direto do banco. */
export async function fetchNotificationTarget(id: string) {
  const { data, error } = await supabase
    .from("notifications")
    .select("roadmap_item_id, inbox_item_id")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function markAllNotificationsRead() {
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .is("read_at", null);
  if (error) throw error;
}

/**
 * Para onde o aviso leva: o quadro da sprint com a tarefa aberta, o Diário de atividades
 * ou o Roadmap (tarefa no backlog do projeto). null se a tarefa não existe mais.
 */
export async function taskLink(itemId: string): Promise<string | null> {
  const { data: item, error } = await supabase
    .from("roadmap_items")
    .select("id, project_id, sprint_id")
    .eq("id", itemId)
    .maybeSingle();
  if (error) throw error;
  if (!item?.project_id) return null;
  if (item.sprint_id) {
    return `/sprint-board?project=${item.project_id}&sprint=${item.sprint_id}&task=${item.id}`;
  }
  const { data: project } = await supabase
    .from("projects")
    .select("project_type")
    .eq("id", item.project_id)
    .maybeSingle();
  return project?.project_type === "log"
    ? `/log?project=${item.project_id}&task=${item.id}`
    : `/roadmap?project=${item.project_id}&task=${item.id}`;
}

/** "agora", "há 5 min", "há 3 h", "há 2 dias", "12/11". */
export function notificationAge(iso: string, now = new Date()) {
  const min = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `há ${d} ${d === 1 ? "dia" : "dias"}`;
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}
