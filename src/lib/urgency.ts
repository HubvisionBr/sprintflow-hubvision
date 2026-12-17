/** Ordem de trabalho: "Urgente" (is_top, posto pelo Admin) acima de tudo e, depois, a importância. */
export type Urgency = { status: string; priority: string; is_top?: boolean | null };

export const priorityRank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export const byPriority = (a: { priority: string }, b: { priority: string }) =>
  (priorityRank[a.priority] ?? 9) - (priorityRank[b.priority] ?? 9);

/** Concluída não pede mais nada: deixa de valer como urgente. */
export const isTop = (t: Pick<Urgency, "status" | "is_top">) => !!t.is_top && t.status !== "done";

export const topFirst = (a: Pick<Urgency, "status" | "is_top">, b: Pick<Urgency, "status" | "is_top">) =>
  Number(isTop(b)) - Number(isTop(a));

export type BoardSort = "newest" | "oldest" | "priority";

export const boardSortOptions: { value: BoardSort; label: string }[] = [
  { value: "newest", label: "Mais recentes" },
  { value: "oldest", label: "Mais antigas" },
  { value: "priority", label: "Importância" },
];

type BoardTask = Urgency & {
  created_at: string;
  updated_at: string;
  status_changed_at?: string | null;
  completed_at?: string | null;
};

/** Quando a atividade entrou na coluna em que está. */
export const columnSince = (t: Omit<BoardTask, "priority" | "is_top">) =>
  t.status === "done" ? (t.completed_at ?? t.status_changed_at ?? t.updated_at) : (t.status_changed_at ?? t.created_at);

/** Ordem do quadro da sprint, igual em todas as colunas: urgentes em cima e, depois, a escolhida. */
export function sortBoard<T extends BoardTask>(items: T[], sort: BoardSort = "newest"): T[] {
  const newest = (a: T, b: T) => new Date(columnSince(b)).getTime() - new Date(columnSince(a)).getTime();
  return [...items].sort(
    (a, b) =>
      topFirst(a, b) ||
      (sort === "oldest" ? -newest(a, b) : sort === "priority" && a.status !== "done" ? byPriority(a, b) || newest(a, b) : newest(a, b))
  );
}

const sortKey = (userId: string | null | undefined) => `sprintflow.board-sort.${userId ?? "anon"}`;

export function loadBoardSort(userId: string | null | undefined): BoardSort {
  try {
    const v = window.localStorage.getItem(sortKey(userId));
    return boardSortOptions.find((o) => o.value === v)?.value ?? "newest";
  } catch {
    return "newest";
  }
}

export function saveBoardSort(userId: string | null | undefined, sort: BoardSort) {
  try {
    window.localStorage.setItem(sortKey(userId), sort);
  } catch {
    // navegador sem armazenamento: a escolha vale só até recarregar
  }
}

/** Acima disso, tudo é urgente e nada é. */
export const MAX_TOP = 3;
