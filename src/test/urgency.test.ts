import { describe, expect, it } from "vitest";
import { groupMyTasks, type MyTask } from "@/lib/my-tasks";
import { sortQa, type QaTask } from "@/lib/qa";
import { columnSince, sortBoard } from "@/lib/urgency";

const ids = (list: { id: string }[]) => list.map((t) => t.id).join("");

describe("urgentes no topo", () => {
  it("quadro: urgente em cima e, depois, quem entrou na coluna por último", () => {
    const t = (id: string, day: number, priority = "medium", is_top = false, status = "in_progress") => {
      const at = `2026-12-${String(day).padStart(2, "0")}T12:00:00+00:00`;
      return { id, priority, is_top, status, created_at: "2026-11-01T12:00:00+00:00", updated_at: "2026-12-30T12:00:00+00:00", status_changed_at: at, completed_at: status === "done" ? at : null };
    };
    const open = [t("a", 2), t("b", 1, "low", true), t("c", 3, "low"), t("d", 1, "high")];
    expect(ids(sortBoard(open))).toBe("bcad");
    expect(ids(sortBoard(open, "oldest"))).toBe("bdac");
    expect(ids(sortBoard(open, "priority"))).toBe("bdac");
    // Concluída não vale como urgente e, por importância, segue da mais recente para a mais antiga.
    const done = [t("a", 1, "critical", true, "done"), t("b", 2, "low", false, "done")];
    expect(ids(sortBoard(done))).toBe("ba");
    expect(ids(sortBoard(done, "priority"))).toBe("ba");
    expect(ids(sortBoard(done, "oldest"))).toBe("ab");
  });

  it("data da coluna: sem registro de mudança vale a criação; concluída, a conclusão", () => {
    const base = { status: "backlog", created_at: "c", updated_at: "u", status_changed_at: null, completed_at: null };
    expect(columnSince(base)).toBe("c");
    expect(columnSince({ ...base, status_changed_at: "s" })).toBe("s");
    expect(columnSince({ ...base, status: "done", status_changed_at: "s", completed_at: "d" })).toBe("d");
    expect(columnSince({ ...base, status: "done" })).toBe("u");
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
