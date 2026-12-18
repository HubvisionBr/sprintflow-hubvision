import { byPriority, topFirst } from "@/lib/urgency";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { fold } from "@/lib/transcript";
import { matchesPerson, type PersonFilter } from "@/lib/person-filter";

/**
 * Teste (QA): tudo que um dev move para "Testando" aparece no card fixo Teste, para o QA testar,
 * aprovar (vai a Concluído) ou reprovar (volta para Fazendo com o dev). O banco decide a coluna
 * (qa_column) e quem pode agir (can_act = Admin ou QA).
 */
export type QaColumn = "waiting" | "testing" | "rejected" | "approved";

/**
 * Quem testa em "Testando" (roadmap_items.test_mode, migration 20270117000000_teste_proprio):
 * "qa" vai para a fila do QA; "self" a própria pessoa testa e conclui. Sem a migration, undefined = QA.
 */
export type TestMode = "qa" | "self";

type TestState = { status: string; test_mode?: string | null };

/** Em Testando, com a própria pessoa testando. */
export const isSelfTest = (t: TestState) => t.status === "testing" && t.test_mode === "self";

/** Está em Testando esperando o QA: só QA ou Admin tiram de lá para Concluído. */
export const waitsForQa = (t: TestState, isAdmin: boolean, isQa: boolean) =>
  t.status === "testing" && t.test_mode !== "self" && !isAdmin && !isQa;

/** Aviso depois de mandar para Testando. */
export const sentToTestMessage = (mode: TestMode) =>
  mode === "self" ? "Em Testando com você. Testou e deu certo? Você mesmo conclui." : "Enviada para teste. O QA foi avisado.";

export type QaTask = {
  id: string;
  task_number: number | null;
  task_prefix: string | null;
  code: string | null;
  title: string;
  status: string;
  kind: string | null;
  priority: string;
  /** Vêm da migration 20261231000000_qa_ordenacao; sem ela, undefined. */
  difficulty_level?: string | null;
  /** Vêm da migration 20270107000000_origem_e_topo; sem ela, undefined. */
  plan_origin?: string | null;
  is_top?: boolean;
  due_date?: string | null;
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
  /** Respostas do dev para o QA; vem da migration 20270103000000_semanal_e_teste. */
  qa_brief?: Json | null;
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

export type QaSort = "default" | "newest" | "oldest" | "priority" | "hardest" | "easiest" | "due" | "rejected";

export const qaSortOptions: { value: QaSort; label: string; needsDetails?: boolean }[] = [
  { value: "default", label: "Ordem da fila" },
  { value: "newest", label: "Mais recentes" },
  { value: "oldest", label: "Mais antigas" },
  { value: "priority", label: "Mais importantes" },
  { value: "hardest", label: "Mais difíceis", needsDetails: true },
  { value: "easiest", label: "Mais fáceis", needsDetails: true },
  { value: "due", label: "Prazo mais próximo", needsDetails: true },
  { value: "rejected", label: "Mais reprovadas" },
];

/** O banco já devolve dificuldade e prazo? (antes da migration esses campos não vêm) */
export const hasQaDetails = (tasks: QaTask[]) => tasks.length === 0 || tasks[0].difficulty_level !== undefined;

/** Quando a atividade chegou na coluna em que está. */
const columnStamp = (t: QaTask) =>
  (t.qa_column === "approved"
    ? t.qa_approved_at
    : t.qa_column === "rejected"
      ? t.qa_last_rejected_at
      : t.qa_column === "testing"
        ? (t.qa_started_at ?? t.qa_entered_at)
        : t.qa_entered_at) ?? "";

const difficultyRank: Record<string, number> = { hard: 0, medium: 1, easy: 2 };

/**
 * Ordena uma coluna do quadro. "default" é a ordem da fila: para testar e em teste, a mais antiga
 * primeiro; reprovadas e aprovadas, a mais recente primeiro. Ela também desempata as outras ordens.
 * Quem não tem dificuldade ou prazo fica no fim.
 */
export function sortQa(tasks: QaTask[], sort: QaSort): QaTask[] {
  const byQueue = (a: QaTask, b: QaTask) => {
    const dir = a.qa_column === "waiting" || a.qa_column === "testing" ? 1 : -1;
    return dir * columnStamp(a).localeCompare(columnStamp(b));
  };
  const compare: Record<QaSort, (a: QaTask, b: QaTask) => number> = {
    // Urgente acima de tudo; o resto por chegada ("Mais importantes" é outra opção).
    default: topFirst,
    newest: (a, b) => columnStamp(b).localeCompare(columnStamp(a)),
    oldest: (a, b) => columnStamp(a).localeCompare(columnStamp(b)),
    priority: byPriority,
    hardest: (a, b) => (difficultyRank[a.difficulty_level ?? ""] ?? 9) - (difficultyRank[b.difficulty_level ?? ""] ?? 9),
    easiest: (a, b) => (difficultyRank[b.difficulty_level ?? ""] ?? -1) - (difficultyRank[a.difficulty_level ?? ""] ?? -1),
    due: (a, b) => (a.due_date || "9999").localeCompare(b.due_date || "9999"),
    rejected: (a, b) => b.qa_reject_count - a.qa_reject_count,
  };
  return [...tasks].sort((a, b) => compare[sort](a, b) || byQueue(a, b));
}

const sortKey = (userId: string | null | undefined) => `sprintflow:qa-sort:${userId ?? "anon"}`;

/** Ordem escolhida pela pessoa, lembrada neste navegador. */
export function loadQaSort(userId: string | null | undefined): QaSort {
  try {
    const v = window.localStorage.getItem(sortKey(userId));
    return qaSortOptions.find((o) => o.value === v)?.value ?? "default";
  } catch {
    return "default";
  }
}

export function saveQaSort(userId: string | null | undefined, sort: QaSort) {
  try {
    window.localStorage.setItem(sortKey(userId), sort);
  } catch {
    // navegador sem armazenamento: a escolha vale só até recarregar
  }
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
