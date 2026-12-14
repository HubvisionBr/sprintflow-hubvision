import { supabase } from "@/integrations/supabase/client";
import { fold } from "@/lib/transcript";
import { matchesPerson, type PersonFilter } from "@/lib/person-filter";

/**
 * Teste (QA): tudo que um dev move para "Testando" aparece no card fixo Teste, para o QA testar,
 * aprovar (vai a Concluído) ou reprovar (volta para Fazendo com o dev). O banco decide a coluna
 * (qa_column) e quem pode agir (can_act = Admin ou QA).
 */
export type QaColumn = "waiting" | "testing" | "rejected" | "approved";

export type QaTask = {
  id: string;
  task_number: number | null;
  task_prefix: string | null;
  code: string | null;
  title: string;
  status: string;
  kind: string | null;
  priority: string;
  task_type: string | null;
  project_id: string;
  project_name: string;
  assignee_id: string | null;
  assignee_name: string | null;
  assignee_avatar_url: string | null;
  user_id: string | null;
  creator_name: string | null;
  qa_state: string | null;
  qa_column: QaColumn;
  qa_entered_at: string | null;
  qa_started_at: string | null;
  qa_tester_id: string | null;
  qa_tester_name: string | null;
  qa_reject_count: number;
  qa_last_reject_reason: string | null;
  qa_last_rejected_at: string | null;
  qa_last_rejected_by: string | null;
  qa_last_rejected_by_name: string | null;
  qa_approved_at: string | null;
  qa_approved_by: string | null;
  qa_approved_by_name: string | null;
  actual_minutes: number | null;
  estimated_minutes: number | null;
  sprint_id: string | null;
  sprint_title: string | null;
  created_at: string;
  status_changed_at: string | null;
  completed_at: string | null;
  description: string | null;
  can_open: boolean;
  can_act: boolean;
};

export async function fetchQaTasks(): Promise<QaTask[]> {
  const { data, error } = await supabase.rpc("list_qa_tasks");
  if (error) throw error;
  return (data as unknown as QaTask[] | null) ?? [];
}

export async function qaStartTest(itemId: string) {
  const { error } = await supabase.rpc("qa_start_test", { _item_id: itemId });
  if (error) throw error;
}

export async function qaApprove(itemId: string) {
  const { error } = await supabase.rpc("qa_approve", { _item_id: itemId });
  if (error) throw error;
}

export async function qaReject(itemId: string, reason: string) {
  const { error } = await supabase.rpc("qa_reject", { _item_id: itemId, _reason: reason.trim() });
  if (error) throw error;
}

export async function qaStopTest(itemId: string) {
  const { error } = await supabase.rpc("qa_stop_test", { _item_id: itemId });
  if (error) throw error;
}

export async function qaReopen(itemId: string, reason: string) {
  const { error } = await supabase.rpc("qa_reopen", { _item_id: itemId, _reason: reason.trim() });
  if (error) throw error;
}

export type QaMoveAction = "start" | "stop" | "reject" | "approve" | "reopen";

/** O que arrastar de uma coluna para outra faz (ou por que não pode). */
export function qaMoveAction(from: QaColumn, to: QaColumn): QaMoveAction | { blocked: string } | null {
  if (from === to) return null;
  if (from === "rejected") return { blocked: "Quem devolve para teste é o dev, depois de corrigir." };
  if (from === "approved") {
    if (to === "rejected") return "reopen";
    return { blocked: "Para reabrir, arraste para Reprovadas e escreva o motivo." };
  }
  if (to === "rejected") return "reject";
  if (to === "approved") return "approve";
  return from === "waiting" ? "start" : "stop";
}

export async function setUserQa(userId: string, isQa: boolean) {
  const { error } = await supabase.rpc("set_user_qa", { _user_id: userId, _is_qa: isQa });
  if (error) throw error;
}

export const qaColumns: { key: QaColumn; label: string; colorClass: string }[] = [
  { key: "waiting", label: "Para testar", colorClass: "bg-warning" },
  { key: "testing", label: "Em teste", colorClass: "bg-info" },
  { key: "rejected", label: "Reprovadas", colorClass: "bg-destructive" },
  { key: "approved", label: "Aprovadas", colorClass: "bg-success" },
];

export function summarizeQa(tasks: Pick<QaTask, "qa_column">[]) {
  const s = { waiting: 0, testing: 0, rejected: 0, approved: 0 };
  for (const t of tasks) if (t.qa_column in s) s[t.qa_column]++;
  return s;
}

export const qaKey = (t: Pick<QaTask, "code">) => t.code;

export function filterQa(
  tasks: QaTask[],
  opts: { projectId?: string | "all"; person?: PersonFilter; userId?: string | null; search?: string }
) {
  const q = fold((opts.search ?? "").trim());
  return tasks.filter((t) => {
    if (opts.projectId && opts.projectId !== "all" && t.project_id !== opts.projectId) return false;
    if (!matchesPerson(t.assignee_id, opts.person ?? "all", opts.userId)) return false;
    if (!q) return true;
    return [t.code ?? "", t.title, t.project_name, t.assignee_name ?? ""].some((v) => fold(v).includes(q));
  });
}

/** Quanto a tarefa vale no avanço: concluída 1, em teste meia, o resto 0. */
export function completionUnits(status: string): number {
  return status === "done" ? 1 : status === "testing" ? 0.5 : 0;
}

export type TestingProgress = { done: number; testing: number; total: number; percent: number };

export function progressWithTesting(items: { status: string }[]): TestingProgress {
  const total = items.length;
  const done = items.filter((i) => i.status === "done").length;
  const testing = items.filter((i) => i.status === "testing").length;
  return { done, testing, total, percent: total ? Math.round(((done + 0.5 * testing) / total) * 100) : 0 };
}

/** Parte da barra que é só "em teste", em %, para o segmento claro depois do sólido. */
export function testingShare(done: number, testing: number, total: number) {
  return total ? Math.round((0.5 * testing / total) * 100) : 0;
}

/** "2 dias", "3 h", "10 min", "agora": tempo desde a data. */
export function waitingFor(iso: string | null | undefined, now = new Date()) {
  if (!iso) return "";
  const min = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (min < 1) return "agora";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "1 dia" : `${d} dias`;
}
