/**
 * Tarefas parecidas (aba Atividades): aponta quando uma atividade nova do planning parece
 * uma tarefa que já existe (backlog ou outra sprint aberta) ou outra atividade deste mesmo
 * planning (ex.: o mesmo assunto falado na pauta de dois projetos).
 *
 * Sem IA, de propósito: pelo código da tarefa ("SF-12") ou pelas palavras do título, com
 * critério rígido para não incomodar. Só aponta; quem decide é o Admin ("Usar a existente",
 * "Excluir", "É outra"). Funções puras: testadas no Vitest.
 */

export type SimilarTask = {
  id: string;
  title: string;
  project_id: string | null;
  task_number: number | null;
  /** "SF-12", quando o projeto tem prefixo. */
  key: string | null;
  /** Sem sprint (backlog) ou numa sprint ainda aberta. */
  where: "backlog" | "sprint";
  sprintTitle?: string | null;
};

export type SimilarDraft = {
  id: string;
  title: string;
  description: string | null;
  project_id: string | null;
  kind: string;
  task_id: string | null;
  decision: string;
  similar_ignored: string[] | null;
};

export type SimilarMatch =
  | { type: "task"; task: SimilarTask; byCode: boolean; inPlanning: boolean }
  | { type: "draft"; draft: SimilarDraft };

// Palavras que não dizem o assunto: artigos, preposições e os verbos de toda tarefa.
const STOP = new Set(
  (
    "a o as os um uma uns umas de da do das dos em na no nas nos para pra pro por pelo pela pelos pelas com sem e ou que " +
    "ao aos se sua seu suas seus mais muito ja tambem ainda sobre entre ate apos como quando onde ser ter estar esta este essa esse " +
    "ajustar ajusta ajuste ajustes criar cria crie fazer faz corrigir corrige correcao implementar implementacao revisar revisao atualizar " +
    "atualizacao verificar melhorar melhoria melhorias adicionar incluir desenvolver testar teste testes validar validacao montar " +
    "configurar configuracao finalizar terminar ver analisar analise definir documentar documentacao preparar colocar mudar " +
    "alterar trocar remover tirar refazer entregar subir publicar levantar estudar checar conferir organizar acompanhar " +
    "novo nova novos novas tela telas parte geral item itens tarefa tarefas atividade atividades"
  ).split(" ")
);

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Palavras do assunto (sem acento, sem as genéricas, plural simples tirado). */
export function subjectWords(title: string) {
  const out = new Set<string>();
  for (const w of fold(title).split(/[^a-z0-9]+/)) {
    if (w.length < 2 || STOP.has(w) || /^\d+$/.test(w)) continue;
    const base = w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w;
    if (!STOP.has(base)) out.add(base);
  }
  return out;
}

/**
 * Nota de 0 a 1 de quão parecidos são dois títulos (0 = não aponta).
 * Rígido: precisa de 2+ palavras do assunto em comum e cobrir boa parte das duas, ou
 * ter exatamente as mesmas palavras do assunto.
 */
export function titleScore(a: string, b: string) {
  const wa = subjectWords(a);
  const wb = subjectWords(b);
  if (!wa.size || !wb.size) return 0;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  if (shared === wa.size && shared === wb.size) return 1;
  if (shared < 2) return 0;
  const dice = (2 * shared) / (wa.size + wb.size);
  return dice >= 0.75 ? dice : 0;
}

/** Códigos de tarefa citados no texto ("SF-12", "sf 12" → "SF-12"). */
export function citedKeys(text: string) {
  const out = new Set<string>();
  for (const m of text.matchAll(/\b([A-Za-z]{1,6})[- ]?(\d{1,5})\b/g)) out.add(`${m[1].toUpperCase()}-${Number(m[2])}`);
  return out;
}

/**
 * A mais parecida de cada atividade nova (ou nada). Tarefas: do mesmo projeto (sem projeto,
 * de qualquer um); o código citado no título ou na descrição vale de qualquer projeto.
 * Outras atividades novas do planning: de qualquer projeto (o mesmo assunto em duas pautas).
 */
export function findSimilar(drafts: SimilarDraft[], tasks: SimilarTask[]) {
  const result = new Map<string, SimilarMatch>();
  const inPlanning = new Set(drafts.map((d) => d.task_id).filter(Boolean) as string[]);
  const byKey = new Map(tasks.filter((t) => t.key).map((t) => [t.key!.toUpperCase(), t]));
  const fresh = drafts.filter((d) => d.kind === "new" && d.decision !== "backlog");

  for (const d of fresh) {
    const ignored = new Set(d.similar_ignored ?? []);
    // 1. Código citado ("é a SF-12").
    let best: { score: number; match: SimilarMatch } | null = null;
    for (const key of citedKeys(`${d.title} ${d.description ?? ""}`)) {
      const t = byKey.get(key);
      if (t && !ignored.has(t.id)) {
        best = { score: 2, match: { type: "task", task: t, byCode: true, inPlanning: inPlanning.has(t.id) } };
        break;
      }
    }
    // 2. Título parecido com uma tarefa aberta.
    if (!best) {
      for (const t of tasks) {
        if (ignored.has(t.id) || (d.project_id && t.project_id !== d.project_id)) continue;
        const score = titleScore(d.title, t.title);
        if (score > (best?.score ?? 0)) best = { score, match: { type: "task", task: t, byCode: false, inPlanning: inPlanning.has(t.id) } };
      }
    }
    // 3. Título parecido com outra atividade nova deste planning.
    for (const o of fresh) {
      if (o.id === d.id || ignored.has(o.id) || (o.similar_ignored ?? []).includes(d.id)) continue;
      const score = titleScore(d.title, o.title);
      // Empate com tarefa: a tarefa que já existe ganha.
      if (score > (best?.score ?? 0)) best = { score, match: { type: "draft", draft: o } };
    }
    if (best) result.set(d.id, best.match);
  }
  return result;
}

/** Frase da linha amarela. */
export function similarLabel(m: SimilarMatch, projectName: (id: string | null) => string) {
  if (m.type === "draft") {
    return `Parece "${m.draft.title}", que também está neste planning (${projectName(m.draft.project_id)})`;
  }
  const t = m.task;
  const name = t.key ? `a ${t.key} "${t.title}"` : `"${t.title}"`;
  if (m.inPlanning) return `Parece ${name}, que já está neste planning`;
  if (t.where === "backlog") return `Parece ${name}, que está no backlog`;
  return `Parece ${name}, que já está na sprint ${t.sprintTitle ? `"${t.sprintTitle}"` : "aberta"}`;
}
