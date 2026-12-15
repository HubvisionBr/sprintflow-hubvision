import { describe, expect, it } from "vitest";
import { canEditInbox, filterInbox, inboxOrigin, usableProjects, type InboxItem, type ProjectOption } from "@/lib/inbox";

const projects: ProjectOption[] = [
  { id: "p1", name: "Portal", user_id: "ana", project_type: "standard" },
  { id: "p2", name: "Autonor", user_id: "bia", project_type: "standard" },
  { id: "p3", name: "Apontamentos", user_id: "ana", project_type: "log" },
  { id: "p4", name: "Chef.IA", user_id: "bia", project_type: "standard" },
];

describe("Backlog sem projeto", () => {
  it("a pessoa vê os projetos de que é dona ou membro, sem os de apontamento", () => {
    const list = usableProjects(projects, new Set(["p4"]), "ana", false);
    expect(list.map((p) => p.name)).toEqual(["Chef.IA", "Portal"]);
  });

  it("o Admin vê todos (menos os de apontamento)", () => {
    expect(usableProjects(projects, new Set(), "zé", true).map((p) => p.id)).toEqual(["p2", "p4", "p1"]);
  });

  it("o espaço do time entra na lista, mesmo sendo de apontamento", () => {
    const shared = { id: "p5", name: "Tarefas avulsas", user_id: "ana", project_type: "log", is_shared: true };
    expect(usableProjects([...projects, shared], new Set(["p5"]), "caio", false).map((p) => p.id)).toEqual(["p5"]);
  });

  it("sem login não vê nenhum", () => {
    expect(usableProjects(projects, new Set(["p1"]), null, false)).toEqual([]);
  });

  it("editar e excluir: quem criou ou Admin", () => {
    expect(canEditInbox({ created_by: "ana" }, "ana", false)).toBe(true);
    expect(canEditInbox({ created_by: "ana" }, "bia", false)).toBe(false);
    expect(canEditInbox({ created_by: "ana" }, "bia", true)).toBe(true);
    expect(canEditInbox({ created_by: null }, "bia", false)).toBe(false);
  });

  it("busca sem acento e filtra por responsável (minhas / a definir)", () => {
    const item = (over: Partial<InboxItem>) => ({ id: Math.random().toString(), title: "x", description: null, assignee_id: null, ...over }) as InboxItem;
    const list = [
      item({ title: "Criar ambiente da Autonor", assignee_id: "ana" }),
      item({ title: "Mapear baixas de títulos", description: "Dashboard do Zera Mais", assignee_id: "bia" }),
      item({ title: "Criar skill TOTS" }),
    ];
    const nameOf = (id: string | null) => (id === "ana" ? "Ana Souza" : id === "bia" ? "Bia" : null);
    const run = (search: string, who: "all" | "mine" | "none") => filterInbox(list, { search, who, userId: "ana", nameOf }).map((i) => i.title);
    expect(run("titulos", "all")).toEqual(["Mapear baixas de títulos"]);
    expect(run("zera", "all")).toEqual(["Mapear baixas de títulos"]);
    expect(run("souza", "all")).toEqual(["Criar ambiente da Autonor"]);
    expect(run("", "mine")).toEqual(["Criar ambiente da Autonor"]);
    expect(run("", "none")).toEqual(["Criar skill TOTS"]);
  });

  it("de onde veio: planning ou quem anotou", () => {
    const nameOf = (id: string | null) => (id === "ana" ? "Ana" : null);
    expect(inboxOrigin({ source: "planning", planning_week: "2026-12-07", created_by: "ana" }, nameOf)).toBe("Veio do planning 07/12 a 11/12");
    expect(inboxOrigin({ source: "manual", planning_week: null, created_by: "ana" }, nameOf)).toBe("Anotado por Ana");
    expect(inboxOrigin({ source: "manual", planning_week: null, created_by: null }, nameOf)).toBe("Anotado por alguém");
  });
});
