import { describe, expect, it } from "vitest";
import {
  emptyFilters,
  filterProjects,
  hasFilters,
  isMyProject,
  movePin,
  pinnedInOrder,
  shiftPin,
  sortProjects,
  togglePin,
  type ProjectStats,
} from "@/lib/project-pins";

const p = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: null as string | null,
  user_id: "owner",
  project_type: "standard",
  project_members: [] as { user_id: string }[],
  ...extra,
});

const stat = (id: string, extra: Partial<ProjectStats> = {}): ProjectStats => ({
  project_id: id,
  open_count: 0,
  overdue_count: 0,
  blocked_count: 0,
  last_activity: null,
  sprint_id: null,
  sprint_title: null,
  sprint_done: 0,
  sprint_total: 0,
  ...extra,
});

describe("fixar e ordenar", () => {
  it("fixa no fim e tira de novo", () => {
    expect(togglePin(["a"], "b")).toEqual(["a", "b"]);
    expect(togglePin(["a", "b"], "a")).toEqual(["b"]);
  });

  it("arrastar põe o projeto no lugar do outro", () => {
    expect(movePin(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
    expect(movePin(["a", "b", "c"], "a", "c")).toEqual(["b", "c", "a"]);
    expect(movePin(["a", "b"], "x", "a")).toEqual(["a", "b"]);
  });

  it("mover uma casa não passa das pontas", () => {
    expect(shiftPin(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(shiftPin(["a", "b"], "a", -1)).toEqual(["a", "b"]);
    expect(shiftPin(["a", "b"], "b", 1)).toEqual(["a", "b"]);
  });

  it("fixados seguem a ordem da pessoa e ignoram projetos que sumiram", () => {
    const list = [p("a", "A"), p("b", "B")];
    expect(pinnedInOrder(list, ["b", "x", "a"]).map((x) => x.id)).toEqual(["b", "a"]);
  });
});

describe("filtros", () => {
  const list = [
    p("1", "Portal de Chamados", { project_members: [{ user_id: "eu" }] }),
    p("2", "HoraPoint", { project_type: "log" }),
    p("3", "Integração", { user_id: "eu" }),
  ];
  const stats = new Map([["2", stat("2", { blocked_count: 1 })]]);

  it("busca sem acento", () => {
    const r = filterProjects(list, { ...emptyFilters("all"), search: "integracao" }, { stats, applyScope: true });
    expect(r.map((x) => x.id)).toEqual(["3"]);
  });

  it("só os meus = dono ou membro", () => {
    const r = filterProjects(list, emptyFilters("mine"), { userId: "eu", stats, applyScope: true });
    expect(r.map((x) => x.id)).toEqual(["1", "3"]);
    expect(isMyProject(list[1], "eu")).toBe(false);
  });

  it("só os meus não vale para os fixados", () => {
    const r = filterProjects(list, emptyFilters("mine"), { userId: "eu", stats, applyScope: false });
    expect(r).toHaveLength(3);
  });

  it("tipo e com atenção", () => {
    expect(filterProjects(list, { ...emptyFilters("all"), kind: "log" }, { stats, applyScope: true }).map((x) => x.id)).toEqual(["2"]);
    expect(filterProjects(list, { ...emptyFilters("all"), attention: true }, { stats, applyScope: true }).map((x) => x.id)).toEqual(["2"]);
  });

  it("filtro ativo compara com o padrão de cada pessoa", () => {
    expect(hasFilters(emptyFilters("mine"), "mine")).toBe(false);
    expect(hasFilters(emptyFilters("all"), "mine")).toBe(true);
  });
});

describe("ordenar", () => {
  it("por último movimento usa a tarefa mais recente", () => {
    const list = [p("a", "A", { updated_at: "2026-12-01T00:00:00Z" }), p("b", "B")];
    const stats = new Map([["b", stat("b", { last_activity: "2026-12-05T00:00:00Z" })]]);
    expect(sortProjects(list, "recent", stats).map((x) => x.id)).toEqual(["b", "a"]);
  });

  it("por nome", () => {
    const list = [p("a", "Zeta"), p("b", "Ágil")];
    expect(sortProjects(list, "name", new Map()).map((x) => x.id)).toEqual(["b", "a"]);
  });
});
