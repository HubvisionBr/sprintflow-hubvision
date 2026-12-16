import { supabase } from "@/integrations/supabase/client";
import { callPlanningAi } from "@/lib/planning-ai";
import { subjectWords } from "@/lib/similar";
import { readSpreadsheetFile, sheetToText } from "@/lib/spreadsheet";
import { fold, normalizeText, readTranscriptFile } from "@/lib/transcript";

/**
 * Pedidos do gestor: a IA separa o texto, a tela sugere quem faz (por fatos, não pela IA), ele
 * revisa e só então o banco cria (manager_create_tasks). O rascunho fica neste navegador.
 */
export type RequestWhen = "now" | "next";

export type RequestContext = {
  sprint: { id: string; number: number | null; week_start: string; week_end: string } | null;
  waiting: { id: string; title: string; project: string | null }[];
  projects: { id: string; name: string; team: string[] }[];
  /** open = atividades abertas com a pessoa agora. */
  people: { id: string; name: string; avatar_url: string | null; open: number }[];
  done: { title: string; project: string; person: string }[];
};

/** Uma atividade como a IA devolve (função planning-ai, modo "split"). */
export type AiRequestItem = {
  titulo: string;
  descricao: string;
  projeto: string;
  responsavel: string;
  prioridade: "baixa" | "media" | "alta" | "critica";
  motivo: string;
  duvida: string;
  project_id: string | null;
  person_id: string | null;
};

export type RequestRow = {
  /** Também é o id no banco: repetir o envio não duplica. */
  id: string;
  keep: boolean;
  title: string;
  description: string;
  projectId: string | null;
  personId: string | null;
  priority: string;
  /** Por que esta pessoa; vazio quando o gestor escolheu. */
  personWhy: string;
  /** O gestor escolheu a pessoa: trocar o projeto não mexe mais nela. */
  personFixed: boolean;
  ai: Pick<AiRequestItem, "projeto" | "responsavel" | "motivo" | "duvida" | "project_id" | "person_id">;
};

export type RequestDraft = { text: string; rows: RequestRow[]; when: RequestWhen };

export const IMPORTANCE = [
  { value: "critical", label: "Urgente" },
  { value: "high", label: "Alta" },
  { value: "medium", label: "Média" },
  { value: "low", label: "Baixa" },
];
const PRIORITY_DB = { baixa: "low", media: "medium", alta: "high", critica: "critical" } as const;

export const MAX_REQUEST_ROWS = 100;
export const MAX_REQUEST_TEXT = 100_000;
const PART_CHARS = 10_000;

// Trazer o pedido -------------------------------------------------------------------------
export const REQUEST_ACCEPT = ".xlsx,.csv,.docx,.txt,.pdf";

/** Planilha, Word, PDF ou texto → texto para a IA. */
export async function readRequestFile(file: File): Promise<string> {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (file.size > 20 * 1024 * 1024) throw new Error("Arquivo grande demais (máximo 20 MB).");
  if (ext === "doc") throw new Error("Esse formato antigo (.doc) não é aceito. Abra no Word e salve como .docx.");
  let text: string;
  if (["xlsx", "xls", "csv"].includes(ext)) text = sheetToText(await readSpreadsheetFile(file));
  else if (ext === "pdf") {
    text = await (await import("@/lib/pdf-text")).readPdfText(file);
    if (text.replace(/\s/g, "").length < 20) throw new Error("Este PDF é uma imagem (escaneado) e não dá para ler. Cole o texto do pedido.");
  } else if (["docx", "txt"].includes(ext)) text = await readTranscriptFile(file);
  else throw new Error("Formato não aceito. Envie planilha (.xlsx ou .csv), Word (.docx), PDF ou .txt.");
  if (!text.trim()) throw new Error("O arquivo está vazio.");
  return text;
}

/** Corta no fim de uma linha (ou, sem quebras, no fim de uma palavra). */
export function splitRequest(text: string, max = PART_CHARS): string[] {
  const parts: string[] = [];
  let rest = normalizeText(text);
  while (rest.length > max) {
    const line = rest.lastIndexOf("\n", max);
    const word = rest.lastIndexOf(" ", max);
    const cut = line > max / 2 ? line : word > 0 ? word : max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return [...parts, rest].filter(Boolean);
}

export async function fetchRequestContext() {
  const { data, error } = await supabase.rpc("manager_request_context");
  if (error) throw error;
  return data as unknown as RequestContext;
}

/** Manda uma parte por vez e junta, sem títulos repetidos. */
export async function askRequest(text: string, onPart: (done: number, total: number) => void): Promise<AiRequestItem[]> {
  const parts = splitRequest(text);
  const found = new Map<string, AiRequestItem>();
  for (const [i, part] of parts.entries()) {
    onPart(i, parts.length);
    const { items } = await callPlanningAi<{ items: AiRequestItem[] }>({ mode: "split", text: part });
    for (const item of items) if (!found.has(fold(item.titulo))) found.set(fold(item.titulo), item);
  }
  return [...found.values()];
}

// Sugerir quem faz ------------------------------------------------------------------------
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Mesmo assunto: 2 palavras em comum ou, em títulos curtos, metade delas. */
function alike(a: Set<string>, b: Set<string>) {
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return shared >= 2 || (shared === 1 && Math.min(a.size, b.size) <= 2);
}

/**
 * Quem o pedido citou; senão, na equipe do projeto, quem mais fez tarefas parecidas; senão, quem
 * está com menos atividades abertas. `extra` = o que este mesmo pedido já deu a cada um.
 */
export function suggestPerson(
  row: { title: string; projectId: string | null; cited: string | null },
  ctx: RequestContext,
  extra: Map<string, number> = new Map()
): { personId: string | null; why: string } {
  const person = (id: string) => ctx.people.find((p) => p.id === id);
  if (row.cited && person(row.cited)) return { personId: row.cited, why: `O pedido cita ${person(row.cited)!.name}.` };
  const project = ctx.projects.find((p) => p.id === row.projectId);
  if (!project) return { personId: null, why: "" };
  const team = ctx.people.filter((p) => project.team.includes(p.id));
  if (!team.length) return { personId: null, why: "Este projeto ainda não tem equipe." };

  const words = subjectWords(row.title);
  const similar = new Map<string, number>();
  for (const d of ctx.done) if (alike(words, subjectWords(d.title))) similar.set(d.person, (similar.get(d.person) ?? 0) + 1);
  const load = (id: string) => (person(id)?.open ?? 0) + (extra.get(id) ?? 0);
  const best = [...team].sort(
    (a, b) => (similar.get(b.id) ?? 0) - (similar.get(a.id) ?? 0) || load(a.id) - load(b.id) || a.name.localeCompare(b.name, "pt-BR")
  )[0];
  const n = similar.get(best.id) ?? 0;
  const open = load(best.id) ? `está com ${plural(load(best.id), "aberta", "abertas")}` : "está sem nada aberto";
  if (n) return { personId: best.id, why: `${best.name} é da equipe, já fez ${plural(n, "parecida", "parecidas")} e ${open}.` };
  if (team.length === 1) return { personId: best.id, why: `${best.name} é a única pessoa da equipe e ${open}.` };
  return { personId: best.id, why: `${best.name} é da equipe, com a menor carga agora: ${open}.` };
}

function loads(rows: RequestRow[], except?: string) {
  const map = new Map<string, number>();
  for (const r of rows) if (r.keep && r.personId && r.id !== except) map.set(r.personId, (map.get(r.personId) ?? 0) + 1);
  return map;
}

export function buildRows(items: AiRequestItem[], ctx: RequestContext): RequestRow[] {
  const rows: RequestRow[] = [];
  for (const i of items.slice(0, MAX_REQUEST_ROWS)) {
    const projectId = ctx.projects.some((p) => p.id === i.project_id) ? i.project_id : null;
    const { personId, why } = suggestPerson({ title: i.titulo, projectId, cited: i.person_id }, ctx, loads(rows));
    rows.push({
      id: crypto.randomUUID(),
      keep: true,
      title: i.titulo,
      description: i.descricao,
      projectId,
      personId,
      priority: PRIORITY_DB[i.prioridade] ?? "medium",
      personWhy: why,
      personFixed: false,
      ai: { projeto: i.projeto, responsavel: i.responsavel, motivo: i.motivo, duvida: i.duvida, project_id: i.project_id, person_id: i.person_id },
    });
  }
  return rows;
}

/** Trocar o projeto sugere de novo a pessoa, a não ser que ele já tenha escolhido uma. */
export function setRowProject(rows: RequestRow[], id: string, projectId: string | null, ctx: RequestContext): RequestRow[] {
  return rows.map((r) => {
    if (r.id !== id) return r;
    if (r.personFixed) return { ...r, projectId };
    const { personId, why } = suggestPerson({ title: r.title, projectId, cited: r.ai.person_id }, ctx, loads(rows, id));
    return { ...r, projectId, personId, personWhy: why };
  });
}

/** O que falta conferir nesta linha (aviso amarelo); vazio = nada. */
export function rowDoubts(r: RequestRow): string[] {
  const out: string[] = [];
  if (!r.projectId) {
    out.push(
      r.ai.projeto && !r.ai.project_id
        ? `O pedido cita "${r.ai.projeto}", que não é um projeto ativo. Vai para o Backlog sem projeto.`
        : "Sem projeto, vai para o Backlog sem projeto."
    );
  }
  if (r.ai.responsavel && !r.ai.person_id && !r.personFixed) out.push(`O pedido cita "${r.ai.responsavel}", que não achei no time.`);
  if (r.ai.duvida) out.push(/[.!?]$/.test(r.ai.duvida) ? r.ai.duvida : `${r.ai.duvida}.`);
  return out;
}

/** O motivo da sugestão, em uma linha. */
export const rowReason = (r: RequestRow) =>
  [r.personWhy, r.ai.motivo && `Importância: ${r.ai.motivo.replace(/[.\s]+$/, "")}.`].filter(Boolean).join(" ");

// Criar -----------------------------------------------------------------------------------
export async function createRequests(rows: RequestRow[], when: RequestWhen) {
  const items = rows
    .filter((r) => r.keep)
    .map((r) => ({
      id: r.id,
      title: r.title.trim(),
      description: r.description.trim() || null,
      project_id: r.projectId,
      assignee_id: r.personId,
      priority: r.priority,
    }));
  const { data, error } = await supabase.rpc("manager_create_tasks", { _items: items, _when: when });
  if (error) throw error;
  return data as { tasks: number; inbox: number };
}

// Rascunho neste navegador -------------------------------------------------------------------
const draftKey = (userId: string) => `sprintflow:pedido-gestor:${userId}`;
export const EMPTY_DRAFT: RequestDraft = { text: "", rows: [], when: "now" };

export function loadRequestDraft(userId: string): RequestDraft {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey(userId)) ?? "null") as RequestDraft | null;
    return d && typeof d.text === "string" && Array.isArray(d.rows) ? { ...EMPTY_DRAFT, ...d } : EMPTY_DRAFT;
  } catch {
    return EMPTY_DRAFT;
  }
}

export function saveRequestDraft(userId: string, draft: RequestDraft) {
  try {
    if (!draft.text.trim() && !draft.rows.length) localStorage.removeItem(draftKey(userId));
    else localStorage.setItem(draftKey(userId), JSON.stringify(draft));
  } catch {
    // Navegador sem espaço ou em modo privado: segue sem rascunho.
  }
}
