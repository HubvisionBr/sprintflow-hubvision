/** Filtro "Pessoa" dos quadros: todas, eu, sem responsável ou o id de uma pessoa. */
export type PersonFilter = "all" | "me" | "none" | (string & {});

export function matchesPerson(
  assigneeId: string | null | undefined,
  filter: PersonFilter,
  userId: string | null | undefined
): boolean {
  if (filter === "all") return true;
  if (filter === "none") return !assigneeId;
  if (filter === "me") return !!userId && assigneeId === userId;
  return assigneeId === filter;
}
