import { describe, expect, it } from "vitest";
import { completionUnits, filterQa, progressWithTesting, qaMoveAction, summarizeQa, waitingFor, type QaTask } from "@/lib/qa";

const t = (o: Partial<QaTask>): QaTask =>
  ({
    id: "1",
    code: "HP-1",
    title: "Login",
    project_id: "p1",
    project_name: "Hub",
    assignee_id: "u1",
    assignee_name: "Maria",
    qa_column: "waiting",
    ...o,
  }) as QaTask;

describe("qa", () => {
  it("summarizeQa conta por coluna", () => {
    const s = summarizeQa([t({}), t({ qa_column: "testing" }), t({ qa_column: "rejected" }), t({ qa_column: "rejected" })]);
    expect(s).toEqual({ waiting: 1, testing: 1, rejected: 2, approved: 0 });
  });

  it("filterQa por projeto, pessoa e busca", () => {
    const list = [t({}), t({ id: "2", project_id: "p2", assignee_id: "u2", assignee_name: "João", title: "Relatório", code: "AB-2" })];
    expect(filterQa(list, { projectId: "p2" })).toHaveLength(1);
    expect(filterQa(list, { person: "me", userId: "u1" })[0].id).toBe("1");
    expect(filterQa(list, { search: "relatorio" })[0].id).toBe("2");
    expect(filterQa(list, { search: "ab-2" })).toHaveLength(1);
    expect(filterQa(list, {})).toHaveLength(2);
  });

  it("completionUnits", () => {
    expect(completionUnits("done")).toBe(1);
    expect(completionUnits("testing")).toBe(0.5);
    expect(completionUnits("in_progress")).toBe(0);
  });

  it("progressWithTesting dá meio ponto para testando", () => {
    expect(progressWithTesting([{ status: "done" }, { status: "testing" }, { status: "backlog" }, { status: "backlog" }])).toEqual({
      done: 1,
      testing: 1,
      total: 4,
      percent: 38,
    });
    expect(progressWithTesting([]).percent).toBe(0);
  });

  it("waitingFor", () => {
    const now = new Date("2026-12-14T12:00:00Z");
    expect(waitingFor("2026-12-12T12:00:00Z", now)).toBe("2 dias");
    expect(waitingFor("2026-12-14T09:00:00Z", now)).toBe("3 h");
    expect(waitingFor("2026-12-14T11:50:00Z", now)).toBe("10 min");
  });
});

describe("qaMoveAction", () => {
  it("mapeia os movimentos permitidos", () => {
    expect(qaMoveAction("waiting", "testing")).toBe("start");
    expect(qaMoveAction("testing", "waiting")).toBe("stop");
    expect(qaMoveAction("waiting", "rejected")).toBe("reject");
    expect(qaMoveAction("testing", "rejected")).toBe("reject");
    expect(qaMoveAction("waiting", "approved")).toBe("approve");
    expect(qaMoveAction("testing", "approved")).toBe("approve");
    expect(qaMoveAction("approved", "rejected")).toBe("reopen");
  });

  it("bloqueia o que só o dev ou o motivo resolve", () => {
    expect(qaMoveAction("rejected", "waiting")).toEqual({ blocked: "Quem devolve para teste é o dev, depois de corrigir." });
    expect(qaMoveAction("rejected", "approved")).toHaveProperty("blocked");
    expect(qaMoveAction("approved", "waiting")).toEqual({ blocked: "Para reabrir, arraste para Reprovadas e escreva o motivo." });
    expect(qaMoveAction("approved", "testing")).toHaveProperty("blocked");
  });

  it("não faz nada na mesma coluna", () => {
    expect(qaMoveAction("testing", "testing")).toBeNull();
  });
});
