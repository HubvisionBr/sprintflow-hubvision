/**
 * Regras do quadro de atividades sem sprint (/log): o diário de apontamento de cada um e o
 * espaço do time "Tarefas avulsas" (is_shared). Só o espaço do time passa pelo Teste (QA).
 */
export const logStatusLabels: Record<string, string> = {
  backlog: "A fazer",
  in_progress: "Fazendo",
  testing: "Testando",
  blocked: "Impedida",
  done: "Feito",
};

const columnColors: Record<string, string> = {
  backlog: "bg-muted-foreground",
  in_progress: "bg-info",
  testing: "bg-warning",
  blocked: "bg-destructive",
  done: "bg-success",
};

export function logColumns(shared: boolean) {
  return Object.entries(logStatusLabels)
    .filter(([key]) => shared || key !== "testing")
    .map(([key, label]) => ({ key, label, colorClass: columnColors[key] }));
}

/** No espaço do time cada um altera o que é seu ou criou; sem responsável, qualquer um. O banco também confere. */
export function canEditLogEntry(
  entry: { user_id: string; assignee_id?: string | null },
  opts: { shared: boolean; isAdmin: boolean; userId?: string | null }
) {
  if (!opts.shared || opts.isAdmin || !entry.assignee_id) return true;
  return entry.assignee_id === opts.userId || entry.user_id === opts.userId;
}

export type LogMove = "none" | "block" | "resolve" | "ask-qa" | "qa-only" | "approve" | "ask-minutes" | "change";

/** O que fazer quando a atividade vai de uma coluna para outra. */
/** selfTest: está em Testando com a própria pessoa testando; ela mesma conclui. */
export function logMove(from: string, to: string, canApprove: boolean, selfTest = false): LogMove {
  if (from === to) return "none";
  // Entrar em Impedida pede a justificativa; sair dela resolve o impedimento.
  if (to === "blocked") return "block";
  if (from === "blocked") return "resolve";
  // Testando pede as respostas para o QA; quem aprova é o QA ou o Admin.
  if (to === "testing") return "ask-qa";
  if (to === "done") {
    if (from !== "testing") return "ask-minutes";
    return canApprove || selfTest ? "approve" : "qa-only";
  }
  return "change";
}
