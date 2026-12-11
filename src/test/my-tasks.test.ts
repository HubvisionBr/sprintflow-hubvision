import { describe, expect, it } from "vitest";
import { filterMyTasks, groupMyTasks, myTaskHref, paginate, showsPriority, type MyProject, type MyTask } from "@/lib/my-tasks";

const task = (over: Partial<MyTask>): MyTask => ({
  id: over.id ?? "t",
  title: "Tarefa",
  status: "backlog",
  priority: "medium",
  due_date: null,
  project_id: "p1",
  sprint_id: null,
  updated_at: "2026-12-07T10:00:00Z",
  ...over,
});

const projects = new Map<string, MyProject>([
  ["p1", { id: "p1", name: "SprintFlow", task_prefix: "SF" }],
  ["p2", { id: "p2", name: "Demandas internas", task_prefix: "DI", project_type: "log" }],
]);

describe("groupMyTasks", () => {
  const now = new Date("2026-12-07T12:00:00");
  it("separa atrasadas, impedidas, em andamento, a fazer e concluídas", () => {
    const g = groupMyTasks(
      [
        task({ id: "late", due_date: "2026-12-01" }),
        task({ id: "blk", status: "blocked", due_date: "2026-12-01" }),
        task({ id: "doing", status: "testing" }),
        task({ id: "todo" }),
        task({ id: "done", status: "done" }),
      ],
      now,
    );
    expect(g.overdue.map((t) => t.id)).toEqual(["late"]);
    expect(g.blocked.map((t) => t.id)).toEqual(["blk"]);
    expect(g.doing.map((t) => t.id)).toEqual(["doing"]);
    expect(g.todo.map((t) => t.id)).toEqual(["todo"]);
    expect(g.done.map((t) => t.id)).toEqual(["done"]);
  });

  it("concluídas mais recentes primeiro e a fazer por prioridade", () => {
    const g = groupMyTasks(
      [
        task({ id: "a", status: "done", completed_at: "2026-12-03T10:00:00Z" }),
        task({ id: "b", status: "done", completed_at: "2026-12-06T10:00:00Z" }),
        task({ id: "low", priority: "low" }),
        task({ id: "crit", priority: "critical" }),
      ],
      now,
    );
    expect(g.done.map((t) => t.id)).toEqual(["b", "a"]);
    expect(g.todo.map((t) => t.id)).toEqual(["crit", "low"]);
  });
});

describe("filterMyTasks", () => {
  const list = [task({ id: "1", title: "Edição de perfil", task_number: 98 }), task({ id: "2", title: "Card", project_id: "p2", task_number: 7 })];
  it("busca sem acento no título, código e projeto", () => {
    expect(filterMyTasks(list, projects, { search: "edicao", projectId: "all" }).map((t) => t.id)).toEqual(["1"]);
    expect(filterMyTasks(list, projects, { search: "di-7", projectId: "all" }).map((t) => t.id)).toEqual(["2"]);
    expect(filterMyTasks(list, projects, { search: "demandas", projectId: "all" }).map((t) => t.id)).toEqual(["2"]);
  });
  it("filtra por projeto", () => {
    expect(filterMyTasks(list, projects, { search: "", projectId: "p1" }).map((t) => t.id)).toEqual(["1"]);
  });
});

describe("paginate", () => {
  const list = Array.from({ length: 23 }, (_, i) => i);
  it("pagina de 10 em 10", () => {
    expect(paginate(list, 0)).toMatchObject({ from: 1, to: 10, pages: 3, total: 23 });
    expect(paginate(list, 2).items).toEqual([20, 21, 22]);
  });
  it("página fora do limite vai para a última; lista vazia tem uma página", () => {
    expect(paginate(list, 9).page).toBe(2);
    expect(paginate([], 0)).toMatchObject({ from: 0, to: 0, pages: 1 });
  });
});

describe("myTaskHref e prioridade", () => {
  it("abre o quadro, o Diário ou o Roadmap", () => {
    expect(myTaskHref(task({ id: "x", sprint_id: "s" }))).toBe("/sprint-board?project=p1&sprint=s&task=x");
    expect(myTaskHref(task({ id: "x", project_id: "p2" }), projects.get("p2"))).toBe("/log?project=p2&task=x");
    expect(myTaskHref(task({ id: "x" }), projects.get("p1"))).toBe("/roadmap?project=p1&task=x");
    expect(myTaskHref(task({ project_id: null }))).toBeNull();
  });
  it("prioridade só aparece se Alta ou Crítica", () => {
    expect(["low", "medium", "high", "critical"].map(showsPriority)).toEqual([false, false, true, true]);
  });
});
