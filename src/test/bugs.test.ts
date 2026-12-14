import { describe, expect, it } from "vitest";
import { activeProjects, bugColumns, bugKey, countByProject, filterBugs, reportedMessage, summarizeBugs, type BugRow } from "@/lib/bugs";

const NOW = new Date("2026-12-07T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

const bug = (over: Partial<BugRow>): BugRow => ({
  id: Math.random().toString(36).slice(2),
  task_number: 1,
  task_prefix: "HP",
  title: "Erro",
  status: "done",
  priority: "medium",
  task_type: null,
  project_id: "hp",
  project_name: "HoraPoint",
  assignee_id: "jean",
  assignee_email: "jean@x.com",
  assignee_display_name: "Jean",
  assignee_avatar_url: null,
  reporter_id: "jean",
  reporter_email: "jean@x.com",
  reporter_display_name: "Jean",
  actual_minutes: 30,
  created_at: daysAgo(2),
  completed_at: daysAgo(2),
  sprint_title: null,
  can_open: true,
  description: null,
  ...over,
});

const bugs: BugRow[] = [
  bug({ task_number: 10, title: "Relatório não abre no celular", actual_minutes: 45 }),
  bug({ task_number: 11, title: "Horário errado", status: "backlog", completed_at: null, actual_minutes: null, created_at: daysAgo(60) }),
  bug({ task_number: 12, title: "Login antigo", created_at: daysAgo(50), completed_at: daysAgo(40) }),
  bug({ task_number: 3, task_prefix: "PC", project_id: "pc", project_name: "Portal de chamados", title: "SLA não calcula", actual_minutes: 60 }),
];

describe("Bugs", () => {
  it("período: corrigidos pela data da correção; abertos aparecem sempre", () => {
    const r = filterBugs(bugs, { status: "all", projectId: "all", period: "30", search: "", now: NOW });
    expect(r.map((b) => b.task_number).sort()).toEqual([10, 11, 3].sort());
    expect(filterBugs(bugs, { status: "all", projectId: "all", period: "all", search: "", now: NOW })).toHaveLength(4);
  });

  it("filtra por situação, projeto e busca sem acento", () => {
    const base = { projectId: "all" as const, period: "all" as const, search: "", now: NOW };
    expect(filterBugs(bugs, { ...base, status: "open" }).map((b) => b.task_number)).toEqual([11]);
    expect(filterBugs(bugs, { ...base, status: "fixed" })).toHaveLength(3);
    expect(filterBugs(bugs, { ...base, status: "all", projectId: "pc" }).map((b) => b.title)).toEqual(["SLA não calcula"]);
    expect(filterBugs(bugs, { ...base, status: "all", search: "relatorio" })).toHaveLength(1);
    expect(filterBugs(bugs, { ...base, status: "all", person: "jean" })).toHaveLength(4);
    expect(filterBugs(bugs, { ...base, status: "all", person: "me", userId: "outro" })).toHaveLength(0);
    expect(filterBugs(bugs, { ...base, status: "all", person: "none" })).toHaveLength(0);
    expect(filterBugs(bugs, { ...base, status: "all", search: "hp-12" }).map((b) => b.title)).toEqual(["Login antigo"]);
  });

  it("conta por projeto: abertos, corrigidos e tempo", () => {
    const c = countByProject(bugs);
    expect(c[0]).toEqual({ projectId: "hp", name: "HoraPoint", open: 1, fixed: 2, minutes: 75 });
    expect(c[1]).toMatchObject({ name: "Portal de chamados", open: 0, fixed: 1, minutes: 60 });
  });

  it("mensagem de sucesso diz onde o bug entrou", () => {
    expect(reportedMessage({ id: "1", key: "HP-13", sprint: "Semana 07/12 a 11/12" }, true)).toBe(
      'Bug HP-13 registrado como corrigido na sprint "Semana 07/12 a 11/12".'
    );
    expect(reportedMessage({ id: "1", key: null, sprint: null }, false)).toBe("Bug registrado no backlog do projeto.");
    expect(bugKey({ task_prefix: "HP", task_number: 13 })).toBe("HP-13");
  });

  it("quadro de Bugs: mesmas colunas de um projeto, com Corrigindo", () => {
    expect(bugColumns.map((c) => c.label)).toEqual(["A fazer", "Corrigindo", "Testando", "Impedida", "Concluído"]);
  });

  it("resumo do card: abertos, impedidos e concluídos em 30 dias", () => {
    const extra = [...bugs, bug({ status: "blocked", completed_at: null })];
    expect(summarizeBugs(extra, NOW)).toEqual({ open: 2, blocked: 1, fixed30: 2 });
  });

  it("registrar bug: só projetos ativos (concluídos e suspensos saem)", () => {
    const list = [
      { id: "a", status: "active" },
      { id: "b", status: "completed" },
      { id: "c", status: "suspended" },
      { id: "d", status: null },
    ];
    expect(activeProjects(list).map((p) => p.id)).toEqual(["a", "d"]);
  });
});
