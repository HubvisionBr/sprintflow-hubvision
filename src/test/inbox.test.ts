import { describe, expect, it } from "vitest";
import { canEditInbox, usableProjects, type ProjectOption } from "@/lib/inbox";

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

  it("sem login não vê nenhum", () => {
    expect(usableProjects(projects, new Set(["p1"]), null, false)).toEqual([]);
  });

  it("editar e excluir: quem criou ou Admin", () => {
    expect(canEditInbox({ created_by: "ana" }, "ana", false)).toBe(true);
    expect(canEditInbox({ created_by: "ana" }, "bia", false)).toBe(false);
    expect(canEditInbox({ created_by: "ana" }, "bia", true)).toBe(true);
    expect(canEditInbox({ created_by: null }, "bia", false)).toBe(false);
  });
});
