import { describe, expect, it } from "vitest";
import { filterTasks, formatMinutes, groupHeadline, groupTasks, progressOf, splitByProject, teamTaskKey, type TeamTask } from "@/lib/team-week";

const task = (over: Partial<TeamTask>): TeamTask => ({
  id: Math.random().toString(36).slice(2),
  task_number: 1,
  task_prefix: "PC",
  title: "Tarefa",
  status: "backlog",
  priority: "medium",
  project_id: "p1",
  project_name: "Portal",
  assignee_id: "ana",
  assignee_email: "ana.souza@x.com",
  assignee_display_name: null,
  assignee_avatar_url: null,
  estimated_minutes: 60,
  actual_minutes: null,
  completed_at: null,
  can_open: true,
  ...over,
});

const tasks: TeamTask[] = [
  task({ task_number: 1, title: "Ajustar login", status: "done", actual_minutes: 90 }),
  task({ task_number: 2, title: "Tela de relatório", status: "in_progress" }),
  task({ task_number: 3, title: "Integração", status: "blocked", assignee_id: "bia", assignee_email: "bia@x.com", assignee_display_name: "Bia" }),
  task({ task_number: 7, title: "Configurar SLAs", project_id: "p2", project_name: "Autonor", task_prefix: "AU", assignee_id: null, assignee_email: null }),
];

describe("Semana do time", () => {
  it("conta concluídas, percentual e horas", () => {
    const p = progressOf(tasks);
    expect(p).toMatchObject({ done: 1, total: 4, percent: 25, doneMinutes: 90, plannedMinutes: 240 });
    expect(progressOf([]).percent).toBe(0);
  });

  it("agrupa por pessoa, com 'Sem responsável' no fim e impedidas primeiro", () => {
    const g = groupTasks(tasks, "person");
    expect(g.map((x) => x.label)).toEqual(["Ana Souza", "Bia", "Sem responsável"]);
    expect(g[0].tasks.map((t) => t.status)).toEqual(["in_progress", "done"]);
    expect(g[0].progress).toMatchObject({ done: 1, total: 2, percent: 50 });
  });

  it("coloca o grupo de quem está vendo em primeiro", () => {
    expect(groupTasks(tasks, "person", "bia").map((x) => x.label)).toEqual(["Bia", "Ana Souza", "Sem responsável"]);
    expect(groupTasks(tasks, "person", "outra").map((x) => x.label)).toEqual(["Ana Souza", "Bia", "Sem responsável"]);
  });

  it("separa as tarefas da pessoa por projeto, na ordem em que aparecem", () => {
    expect(splitByProject(tasks).map((b) => [b.label, b.tasks.length])).toEqual([["Portal", 3], ["Autonor", 1]]);
  });

  it("resume o que está acontecendo no grupo", () => {
    const doing = task({ status: "in_progress", title: "Tela" });
    expect(groupHeadline([doing, task({ status: "blocked" })])).toEqual({ status: "in_progress", text: "Tela" });
    expect(groupHeadline([doing, doing]).text).toBe("Tela e mais 1");
    expect(groupHeadline([task({ status: "blocked", title: "API" })]).text).toBe("Impedida: API");
    expect(groupHeadline([task({ status: "testing" }), task({ status: "done" })]).text).toBe("1 em teste");
    expect(groupHeadline([task({ status: "done" })]).text).toBe("Tudo concluído");
    expect(groupHeadline([task({})]).text).toBe("Nada em andamento agora");
  });

  it("agrupa por projeto em ordem alfabética", () => {
    const g = groupTasks(tasks, "project");
    expect(g.map((x) => x.label)).toEqual(["Autonor", "Portal"]);
    expect(g[1].tasks[0].status).toBe("blocked");
  });

  it("filtra por status e busca por código, título ou pessoa sem acento", () => {
    expect(filterTasks(tasks, "blocked", "")).toHaveLength(1);
    expect(filterTasks(tasks, "all", "au-7").map((t) => t.title)).toEqual(["Configurar SLAs"]);
    expect(filterTasks(tasks, "all", "relatorio")).toHaveLength(1);
    expect(filterTasks(tasks, "all", "bia")).toHaveLength(1);
    expect(filterTasks(tasks, "done", "relatorio")).toHaveLength(0);
  });

  it("código da tarefa e tempo legível", () => {
    expect(teamTaskKey(tasks[3])).toBe("AU-7");
    expect(teamTaskKey(task({ task_prefix: null }))).toBeNull();
    expect(formatMinutes(45)).toBe("45min");
    expect(formatMinutes(120)).toBe("2h");
    expect(formatMinutes(95)).toBe("1h35");
    expect(formatMinutes(null)).toBe("0min");
  });
});
