/** Ordem de trabalho: "Urgente" (is_top, posto pelo Admin) acima de tudo e, depois, a importância. */
export type Urgency = { status: string; priority: string; is_top?: boolean | null };

export const priorityRank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export const byPriority = (a: { priority: string }, b: { priority: string }) =>
  (priorityRank[a.priority] ?? 9) - (priorityRank[b.priority] ?? 9);

/** Concluída não pede mais nada: deixa de valer como urgente. */
export const isTop = (t: Pick<Urgency, "status" | "is_top">) => !!t.is_top && t.status !== "done";

export const topFirst = (a: Pick<Urgency, "status" | "is_top">, b: Pick<Urgency, "status" | "is_top">) =>
  Number(isTop(b)) - Number(isTop(a));

/** Abertas por urgência e importância, mantendo a ordem recebida nos empates; concluídas como vieram. */
export function sortByUrgency<T extends Urgency>(items: T[]): T[] {
  return [
    ...items.filter((i) => i.status !== "done").sort((a, b) => topFirst(a, b) || byPriority(a, b)),
    ...items.filter((i) => i.status === "done"),
  ];
}

/** Acima disso, tudo é urgente e nada é. */
export const MAX_TOP = 3;
