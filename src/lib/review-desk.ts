/**
 * Mesa de revisão das atividades do planning (aba Atividades): regras sem banco, testáveis.
 * Agrupa por projeto na ordem da pauta e monta as mudanças em lote.
 */
import { draftIssues, isIncluded, type PlanningDraft } from "@/lib/planning";

type DeskDraft = Pick<
  PlanningDraft,
  "id" | "title" | "project_id" | "assignee_id" | "estimated_minutes" | "priority" | "decision" | "kind" | "source" | "review_status"
>;

export type DeskGroup<T extends DeskDraft = DeskDraft> = {
  /** id do projeto, ou "none" para "Projeto a definir". */
  key: string;
  projectId: string | null;
  name: string;
  /** Posição na pauta (1, 2…); null = fora da pauta. */
  position: number | null;
  drafts: T[];
  /** Minutos estimados somados. */
  minutes: number;
  /** Atividades sem tempo estimado. */
  withoutEstimate: number;
  /** Atividades que ainda têm algo a resolver (a revisar, sem responsável…). */
  pending: number;
};

export const NO_PROJECT_KEY = "none";

/**
 * Grupos na ordem da pauta da reunião; depois os projetos fora da pauta (por nome); por
 * último "Projeto a definir". Dentro do grupo, o que tem pendência vem primeiro.
 */
export function groupDrafts<T extends DeskDraft>(drafts: T[], agenda: string[], projectName: Map<string, string>, participants?: Set<string> | null): DeskGroup<T>[] {
  const by = new Map<string, T[]>();
  for (const d of drafts) {
    const key = d.project_id ?? NO_PROJECT_KEY;
    by.set(key, [...(by.get(key) ?? []), d]);
  }
  const groups: DeskGroup<T>[] = [];
  for (const [key, list] of by) {
    const projectId = key === NO_PROJECT_KEY ? null : key;
    const at = projectId ? agenda.indexOf(projectId) : -1;
    const sorted = list
      .map((d, i) => ({ d, i, p: draftIssues(d, undefined, participants).length > 0 }))
      .sort((a, b) => Number(b.p) - Number(a.p) || a.i - b.i)
      .map((x) => x.d);
    groups.push({
      key,
      projectId,
      name: projectId ? projectName.get(projectId) ?? "Projeto" : "Projeto a definir",
      position: at >= 0 ? at + 1 : null,
      drafts: sorted,
      minutes: sorted.reduce((s, d) => s + (isIncluded(d) ? d.estimated_minutes ?? 0 : 0), 0),
      withoutEstimate: sorted.filter((d) => isIncluded(d) && d.estimated_minutes == null).length,
      pending: sorted.filter((d) => draftIssues(d, undefined, participants).length > 0).length,
    });
  }
  const rank = (g: DeskGroup<T>) => (g.projectId == null ? 2 : g.position != null ? 0 : 1);
  return groups.sort(
    (a, b) => rank(a) - rank(b) || (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name, "pt-BR")
  );
}

/** O que muda numa ou em várias atividades de uma vez. */
export type DraftChange = {
  assignee_id?: string | null;
  project_id?: string | null;
  estimated_minutes?: number | null;
  priority?: string;
  title?: string;
  /** Só confirmar as sugestões da IA, sem mudar mais nada. */
  confirm?: true;
};

export type DraftPatch = {
  assignee_id?: string | null;
  project_id?: string | null;
  estimated_minutes?: number | null;
  priority?: string;
  title?: string;
  review_status?: string;
};

/**
 * Transforma a mudança em atualizações por atividade.
 * - Tarefa que já existe (do backlog ou da semana anterior) não muda de projeto nem de título.
 * - Mexer numa sugestão da IA conta como revisada (igual a salvar na janela de edição).
 * - Atividade que não mudaria nada fica de fora.
 */
export function planDraftChange(drafts: DeskDraft[], change: DraftChange) {
  const updates: { id: string; patch: DraftPatch }[] = [];
  let skippedFixed = 0;
  for (const d of drafts) {
    const patch: DraftPatch = {};
    const fixed = d.kind !== "new";
    if ("assignee_id" in change && change.assignee_id !== d.assignee_id) patch.assignee_id = change.assignee_id ?? null;
    if ("estimated_minutes" in change && change.estimated_minutes !== d.estimated_minutes) patch.estimated_minutes = change.estimated_minutes ?? null;
    if (change.priority && change.priority !== d.priority) patch.priority = change.priority;
    if ("project_id" in change && change.project_id !== d.project_id) {
      if (fixed) skippedFixed++;
      else patch.project_id = change.project_id ?? null;
    }
    if (change.title != null && change.title.trim() !== d.title) {
      if (fixed) skippedFixed++;
      else patch.title = change.title.trim();
    }
    const touched = Object.keys(patch).length > 0 || change.confirm;
    if (touched && d.source === "ai" && d.review_status === "pending") patch.review_status = "confirmed";
    if (Object.keys(patch).length) updates.push({ id: d.id, patch });
  }
  return { updates, skippedFixed };
}

/** Junta as atualizações iguais para mandar ao banco de uma vez só. */
export function batchUpdates(updates: { id: string; patch: DraftPatch }[]) {
  const by = new Map<string, { ids: string[]; patch: DraftPatch }>();
  for (const u of updates) {
    const key = JSON.stringify(Object.entries(u.patch).sort(([a], [b]) => a.localeCompare(b)));
    const e = by.get(key) ?? { ids: [], patch: u.patch };
    e.ids.push(u.id);
    by.set(key, e);
  }
  return [...by.values()];
}

/** Aplica a mudança na lista em memória (para a tela responder na hora). */
export function applyPatches<T extends DeskDraft>(drafts: T[], updates: { id: string; patch: DraftPatch }[]): T[] {
  const by = new Map(updates.map((u) => [u.id, u.patch]));
  return drafts.map((d) => (by.has(d.id) ? { ...d, ...by.get(d.id) } : d));
}

/** Frase do aviso depois de uma mudança em lote. */
export function changeSummary(count: number, skippedFixed: number) {
  const base = count === 0 ? "Nada mudou." : count === 1 ? "1 atividade atualizada." : `${count} atividades atualizadas.`;
  if (!skippedFixed) return base;
  return `${base} ${skippedFixed === 1 ? "1 tarefa que já existe manteve" : `${skippedFixed} tarefas que já existem mantiveram`} o projeto.`;
}
