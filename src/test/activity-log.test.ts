import { describe, expect, it } from "vitest";
import { canEditLogEntry, logColumns, logMove } from "@/lib/activity-log";

describe("logColumns", () => {
  it("Testando só existe no espaço do time", () => {
    expect(logColumns(true).map((c) => c.label)).toEqual(["A fazer", "Fazendo", "Testando", "Impedida", "Feito"]);
    expect(logColumns(false).map((c) => c.label)).toEqual(["A fazer", "Fazendo", "Impedida", "Feito"]);
  });
});

describe("logMove", () => {
  it("ir para Testando sempre pede as respostas do QA", () => {
    for (const from of ["backlog", "in_progress", "done"]) expect(logMove(from, "testing", false)).toBe("ask-qa");
  });

  it("só o QA ou o Admin tira de Testando direto para Feito", () => {
    expect(logMove("testing", "done", false)).toBe("qa-only");
    expect(logMove("testing", "done", true)).toBe("approve");
    // Teste próprio: a própria pessoa conclui.
    expect(logMove("testing", "done", false, true)).toBe("approve");
    expect(logMove("in_progress", "done", false)).toBe("ask-minutes");
  });

  it("impedida entra e sai pelas janelas de impedimento, inclusive a caminho de Testando", () => {
    expect(logMove("testing", "blocked", false)).toBe("block");
    expect(logMove("blocked", "testing", false)).toBe("resolve");
    expect(logMove("blocked", "done", true)).toBe("resolve");
  });

  it("o resto só troca a coluna", () => {
    expect(logMove("testing", "in_progress", false)).toBe("change");
    expect(logMove("backlog", "backlog", false)).toBe("none");
  });
});

describe("canEditLogEntry", () => {
  const entry = { user_id: "criou", assignee_id: "faz" };
  const can = (userId: string, o: { shared?: boolean; isAdmin?: boolean } = {}) =>
    canEditLogEntry(entry, { shared: true, isAdmin: false, userId, ...o });

  it("no espaço do time: responsável, quem criou e Admin", () => {
    expect(can("faz")).toBe(true);
    expect(can("criou")).toBe(true);
    expect(can("outra")).toBe(false);
    expect(can("outra", { isAdmin: true })).toBe(true);
    expect(canEditLogEntry({ user_id: "criou", assignee_id: null }, { shared: true, isAdmin: false, userId: "outra" })).toBe(true);
  });

  it("no diário pessoal nada muda", () => {
    expect(can("outra", { shared: false })).toBe(true);
  });
});
