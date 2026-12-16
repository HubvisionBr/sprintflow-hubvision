import { describe, expect, it } from "vitest";
import { groupMyTasks, type MyTask } from "@/lib/my-tasks";
import { sortQa, type QaTask } from "@/lib/qa";
import { sortByUrgency } from "@/lib/urgency";

const ids = (list: { id: string }[]) => list.map((t) => t.id).join("");

describe("urgentes no topo", () => {
  it("quadro: urgente, importância, ordem recebida; concluídas não mudam", () => {
    const t = (id: string, priority: string, is_top?: boolean, status = "backlog") => ({ id, priority, is_top, status });
    expect(ids(sortByUrgency([t("a", "medium"), t("b", "low", true), t("c", "high"), t("d", "medium")]))).toBe("bcad");
    expect(ids(sortByUrgency([t("a", "low", false, "done"), t("b", "critical", true, "done")]))).toBe("ab");
  });

  it("minhas tarefas: seção própria, sem repetir embaixo", () => {
    const t = (over: Partial<MyTask>) =>
      ({ id: "", title: "", status: "backlog", priority: "medium", due_date: null, project_id: "p", sprint_id: null, updated_at: "", ...over }) as MyTask;
    const g = groupMyTasks([
      t({ id: "a", is_top: true, due_date: "2020-01-01" }),
      t({ id: "b", is_top: true, status: "blocked", priority: "high" }),
      t({ id: "c", is_top: true, status: "testing" }),
      t({ id: "d", is_top: true, status: "done" }),
      t({ id: "e" }),
    ]);
    expect([g.top, g.overdue, g.blocked, g.doing, g.todo, g.done].map(ids)).toEqual(["ba", "", "", "c", "e", "d"]);
  });

  it("teste: urgente primeiro, depois quem chegou antes", () => {
    const t = (id: string, at: string, over: Partial<QaTask> = {}) =>
      ({ id, status: "testing", qa_column: "waiting", priority: "medium", qa_entered_at: at, created_at: at, qa_reject_count: 0, ...over }) as QaTask;
    const list = [t("a", "2026-12-01"), t("b", "2026-12-02"), t("c", "2026-12-03", { priority: "high" }), t("d", "2026-12-04", { is_top: true, priority: "low" })];
    expect(ids(sortQa(list, "default"))).toBe("dabc");
    expect(ids(sortQa(list, "oldest"))).toBe("abcd");
  });
});
