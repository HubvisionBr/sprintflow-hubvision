import { supabase } from "@/integrations/supabase/client";

/** Números de um card de projeto (project_card_stats). */
export type ProjectStats = {
  project_id: string;
  open_count: number;
  overdue_count: number;
  blocked_count: number;
  last_activity: string | null;
  sprint_id: string | null;
  sprint_title: string | null;
  sprint_done: number;
  /** Tarefas da sprint em Testando (valem meia concluída na barra). Ausente em banco antigo. */
  sprint_testing?: number;
  sprint_total: number;
};

/** O mínimo de um projeto que a tela Meus projetos usa para filtrar e ordenar. */
export type ProjectLike = {
  id: string;
  name: string;
  created_at: string;
  user_id: string;
  project_type?: string | null;
  project_members?: { user_id: string }[] | null;
};

export type ProjectSort = "recent" | "name" | "newest";
export type ProjectScope = "all" | "mine";
export type ProjectKind = "all" | "standard" | "log";

export type ProjectFilters = {
  search: string;
  scope: ProjectScope;
  kind: ProjectKind;
  /** Só projetos com tarefa atrasada ou impedida. */
  attention: boolean;
};

export const emptyFilters = (scope: ProjectScope): ProjectFilters => ({
  search: "",
  scope,
  kind: "all",
  attention: false,
});

export const sortLabels: Record<ProjectSort, string> = {
  recent: "Mexidos por último",
  name: "Nome (A–Z)",
  newest: "Criados por último",
};

/** Projetos fixados da pessoa logada, na ordem dela (vazio se a migration não foi aplicada). */
export async function fetchProjectPins(): Promise<string[]> {
  const { data, error } = await supabase
    .from("project_pins")
    .select("project_id, position")
    .order("position", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => r.project_id);
}

export async function saveProjectPins(ids: string[]) {
  const { error } = await supabase.rpc("set_project_pins", { _project_ids: ids });
  if (error) throw error;
}

export async function fetchProjectStats(): Promise<ProjectStats[]> {
  const { data, error } = await supabase.rpc("project_card_stats");
  if (error) throw error;
  return (data ?? []) as ProjectStats[];
}

/** Fixa no fim da lista ou tira, conforme já esteja fixado. */
export function togglePin(pins: string[], id: string): string[] {
  return pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id];
}

/** Move um fixado para a posição de outro (arrastar e soltar). */
export function movePin(pins: string[], id: string, targetId: string): string[] {
  if (id === targetId) return pins;
  const from = pins.indexOf(id);
  const to = pins.indexOf(targetId);
  if (from < 0 || to < 0) return pins;
  const next = pins.slice();
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

/** Move um fixado uma casa para a esquerda (-1) ou direita (+1). */
export function shiftPin(pins: string[], id: string, delta: -1 | 1): string[] {
  const from = pins.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= pins.length) return pins;
  const next = pins.slice();
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** A pessoa é dona ou membro do projeto? */
export function isMyProject(p: ProjectLike, userId: string | undefined): boolean {
  if (!userId) return false;
  return p.user_id === userId || (p.project_members ?? []).some((m) => m.user_id === userId);
}

export function hasFilters(f: ProjectFilters, defaultScope: ProjectScope): boolean {
  return f.search.trim() !== "" || f.kind !== "all" || f.attention || f.scope !== defaultScope;
}

/**
 * Aplica busca, tipo e "com atenção". O "Só os meus" vale só para a lista de todos:
 * um projeto fixado continua aparecendo nos fixados (foi escolha da pessoa).
 */
export function filterProjects<T extends ProjectLike>(
  projects: T[],
  f: ProjectFilters,
  opts: { userId?: string; stats: Map<string, ProjectStats>; applyScope: boolean }
): T[] {
  const q = normalize(f.search);
  return projects.filter((p) => {
    if (q && !normalize(p.name).includes(q)) return false;
    if (f.kind !== "all" && (p.project_type ?? "standard") !== f.kind) return false;
    if (f.attention) {
      const s = opts.stats.get(p.id);
      if (!s || (s.overdue_count === 0 && s.blocked_count === 0)) return false;
    }
    if (opts.applyScope && f.scope === "mine" && !isMyProject(p, opts.userId)) return false;
    return true;
  });
}

/** Última vez que o projeto foi mexido: a tarefa mais recente ou o próprio projeto. */
export function lastTouched(p: ProjectLike & { updated_at?: string | null }, stats?: ProjectStats): string | null {
  const a = stats?.last_activity ?? null;
  const b = p.updated_at ?? null;
  if (!a) return b;
  if (!b) return a;
  return new Date(a) > new Date(b) ? a : b;
}

export function sortProjects<T extends ProjectLike & { updated_at?: string | null }>(
  projects: T[],
  sort: ProjectSort,
  stats: Map<string, ProjectStats>
): T[] {
  const list = projects.slice();
  if (sort === "name") return list.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  if (sort === "newest")
    return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const time = (p: T) => {
    const t = lastTouched(p, stats.get(p.id));
    return t ? new Date(t).getTime() : new Date(p.created_at).getTime();
  };
  return list.sort((a, b) => time(b) - time(a));
}

/** Os fixados, na ordem da pessoa, só com projetos que ainda existem na lista. */
export function pinnedInOrder<T extends ProjectLike>(projects: T[], pins: string[]): T[] {
  const byId = new Map(projects.map((p) => [p.id, p]));
  return pins.map((id) => byId.get(id)).filter((p): p is T => !!p);
}
