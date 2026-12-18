import { describe, expect, it, vi } from "vitest";
import { isSelfTest, sentToTestMessage, waitsForQa, completionUnits, filterQa, hasQaDetails, loadQaSort, progressWithTesting, qaMoveAction, saveQaSort, sortQa, summarizeQa, waitingFor, type QaTask } from "@/lib/qa";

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

describe("sortQa", () => {
  const list = [
    t({ id: "a", qa_entered_at: "2026-12-10T10:00:00Z", priority: "low", difficulty_level: "easy", due_date: null, qa_reject_count: 0 }),
    t({ id: "b", qa_entered_at: "2026-12-12T10:00:00Z", priority: "critical", difficulty_level: "hard", due_date: "2026-12-20", qa_reject_count: 2 }),
    t({ id: "c", qa_entered_at: "2026-12-11T10:00:00Z", priority: "high", difficulty_level: null, due_date: "2026-12-18", qa_reject_count: 0 }),
  ];
  const ids = (l: QaTask[]) => l.map((x) => x.id).join("");

  it("cada ordem, com a fila desempatando e os vazios no fim", () => {
    expect(ids(sortQa(list, "default"))).toBe("acb");
    expect(ids(sortQa(list, "oldest"))).toBe("acb");
    expect(ids(sortQa(list, "newest"))).toBe("bca");
    expect(ids(sortQa(list, "priority"))).toBe("bca");
    expect(ids(sortQa(list, "hardest"))).toBe("bac");
    expect(ids(sortQa(list, "easiest"))).toBe("abc");
    expect(ids(sortQa(list, "due"))).toBe("cba");
    expect(ids(sortQa(list, "rejected"))).toBe("bac");
  });

  it("na ordem da fila, aprovadas vêm da mais recente para a mais antiga", () => {
    const done = [
      t({ id: "x", qa_column: "approved", qa_approved_at: "2026-12-01T10:00:00Z" }),
      t({ id: "y", qa_column: "approved", qa_approved_at: "2026-12-05T10:00:00Z" }),
    ];
    expect(ids(sortQa(done, "default"))).toBe("yx");
    expect(ids(sortQa(done, "oldest"))).toBe("xy");
  });

  it("lembra a escolha de cada pessoa e ignora valor inválido", () => {
    const store = new Map<string, string>();
    vi.spyOn(window, "localStorage", "get").mockReturnValue({
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    } as unknown as Storage);
    saveQaSort("u1", "priority");
    expect(loadQaSort("u1")).toBe("priority");
    expect(loadQaSort("u2")).toBe("default");
    window.localStorage.setItem("sprintflow:qa-sort:u2", "xyz");
    expect(loadQaSort("u2")).toBe("default");
    vi.restoreAllMocks();
  });

  it("sabe quando o banco ainda não manda dificuldade e prazo", () => {
    expect(hasQaDetails([t({})])).toBe(false);
    expect(hasQaDetails([t({ difficulty_level: null })])).toBe(true);
  });
});

describe("teste próprio", () => {
  it("só QA ou Admin concluem o que espera o QA; no teste próprio, a pessoa conclui", () => {
    expect(waitsForQa({ status: "testing", test_mode: "qa" }, false, false)).toBe(true);
    expect(waitsForQa({ status: "testing" }, false, false)).toBe(true);
    expect(waitsForQa({ status: "testing", test_mode: "qa" }, true, false)).toBe(false);
    expect(waitsForQa({ status: "testing", test_mode: "qa" }, false, true)).toBe(false);
    expect(waitsForQa({ status: "testing", test_mode: "self" }, false, false)).toBe(false);
    expect(waitsForQa({ status: "in_progress", test_mode: "qa" }, false, false)).toBe(false);
  });

  it("selo só em Testando", () => {
    expect(isSelfTest({ status: "testing", test_mode: "self" })).toBe(true);
    expect(isSelfTest({ status: "done", test_mode: "self" })).toBe(false);
    expect(isSelfTest({ status: "testing", test_mode: null })).toBe(false);
  });

  it("aviso depois de enviar", () => {
    expect(sentToTestMessage("qa")).toMatch(/QA foi avisado/);
    expect(sentToTestMessage("self")).toMatch(/Você mesmo conclui/);
  });
});
