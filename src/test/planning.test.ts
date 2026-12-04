import { describe, expect, it } from "vitest";
import { computeLoads, draftIssues, joinsProject, loadTone, projectJoins, upcomingWeeks, weekLabel, workWeekDays } from "@/lib/planning";
import { getErrorMessage } from "@/lib/errors";

const caps = new Map([
  ["ana", { work_minutes_per_day: 480, work_days: [1, 2, 3, 4, 5] }],
  ["est", { work_minutes_per_day: 360, work_days: [1, 2, 3, 4, 5] }],
]);

describe("semanas do planning", () => {
  it("na segunda e na terça dá para planejar esta semana", () => {
    const weeks = upcomingWeeks(new Date(2026, 11, 1)); // terça, 01/12/2026
    expect(weeks[0]).toMatchObject({ start: "2026-11-30", label: "30/11 a 04/12", hint: "Esta semana" });
    expect(weeks[1]).toMatchObject({ start: "2026-12-07", label: "07/12 a 11/12", hint: "Próxima semana" });
    expect(weeks).toHaveLength(4);
  });

  it("da quarta em diante começa na próxima semana", () => {
    const weeks = upcomingWeeks(new Date(2026, 11, 4)); // sexta, 04/12/2026
    expect(weeks[0]).toMatchObject({ start: "2026-12-07", hint: "Próxima semana" });
    expect(weeks[1]).toMatchObject({ start: "2026-12-14", hint: "Daqui a 2 semanas" });
    expect(weeks).toHaveLength(4);
  });

  it("domingo: a semana que termina nele já não aparece", () => {
    expect(upcomingWeeks(new Date(2026, 11, 6))[0].start).toBe("2026-12-07");
  });

  it("dias úteis com data", () => {
    expect(weekLabel("2026-12-07")).toBe("07/12 a 11/12");
    expect(workWeekDays("2026-12-07").map((d) => `${d.name} ${d.date}`)).toEqual([
      "Seg 07/12",
      "Ter 08/12",
      "Qua 09/12",
      "Qui 10/12",
      "Sex 11/12",
    ]);
  });
});

describe("o que falta no rascunho", () => {
  const members = new Map([["p1", new Set(["ana"])]]);
  const base = { title: "Tela de login", project_id: "p1", assignee_id: "ana", decision: "include" };

  it("pronto quando tem título, projeto e responsável do projeto", () => {
    expect(draftIssues(base, members)).toEqual([]);
  });

  it("aponta cada falta", () => {
    expect(draftIssues({ ...base, title: " " }, members)).toContain("Sem título");
    expect(draftIssues({ ...base, project_id: null }, members)).toContain("Sem projeto");
    expect(draftIssues({ ...base, assignee_id: null }, members)).toContain("Sem responsável");
    // Fora do projeto não é problema: entra no projeto ao finalizar.
    expect(draftIssues({ ...base, assignee_id: "bob" }, members)).toEqual([]);
    expect(joinsProject({ ...base, assignee_id: "bob" }, members)).toBe(true);
    expect(joinsProject(base, members)).toBe(false);
    expect(joinsProject({ ...base, assignee_id: "bob", decision: "backlog" }, members)).toBe(false);
    expect(
      projectJoins([{ ...base, assignee_id: "bob" }, { ...base, assignee_id: "bob" }, { ...base, assignee_id: "ana" }], members)
    ).toEqual([{ userId: "bob", projectId: "p1" }]);
  });

  it("pendência que volta ao backlog não precisa de nada", () => {
    expect(draftIssues({ ...base, assignee_id: null, decision: "backlog" }, members)).toEqual([]);
  });
});

describe("carga da semana", () => {
  it("cores: verde até 80%, amarelo até 100%, vermelho acima", () => {
    expect(loadTone(1920, 2400)).toBe("ok");
    expect(loadTone(2000, 2400)).toBe("warn");
    expect(loadTone(2400, 2400)).toBe("warn");
    expect(loadTone(2401, 2400)).toBe("over");
    expect(loadTone(0, 0)).toBe("empty");
    expect(loadTone(60, 0)).toBe("over");
  });

  it("soma por pessoa, desconta feriado e respeita ajuste da semana", () => {
    const drafts = [
      { assignee_id: "ana", estimated_minutes: 600, decision: "include" },
      { assignee_id: "ana", estimated_minutes: null, decision: "include" },
      { assignee_id: "ana", estimated_minutes: 300, decision: "backlog" },
      { assignee_id: "est", estimated_minutes: 1800, decision: "include" },
      { assignee_id: null, estimated_minutes: 60, decision: "include" },
    ];
    const loads = computeLoads(drafts, caps, [3], new Map([["est", 1200]]));
    const ana = loads.find((l) => l.userId === "ana")!;
    const est = loads.find((l) => l.userId === "est")!;
    expect(ana).toMatchObject({ count: 2, minutes: 600, withoutEstimate: 1, available: 1920, adjusted: false, tone: "ok" });
    expect(est).toMatchObject({ count: 1, minutes: 1800, available: 1200, adjusted: true, tone: "over" });
    expect(loads).toHaveLength(2);
  });
});

describe("mensagens de erro do banco", () => {
  it("regra escrita por nós aparece como foi escrita", () => {
    expect(getErrorMessage({ code: "23514", message: "Explique por que a tarefa está mudando de sprint." })).toBe(
      "Explique por que a tarefa está mudando de sprint."
    );
    expect(getErrorMessage({ code: "42501", message: "Só o Admin pode mexer no planning." })).toBe("Só o Admin pode mexer no planning.");
  });

  it("mensagem técnica do Postgres continua escondida", () => {
    expect(
      getErrorMessage({ code: "23514", message: 'new row for relation "x" violates check constraint "y"' })
    ).toBe("Algum valor informado não é válido. Revise os campos.");
    expect(getErrorMessage({ code: "42501", message: "permission denied for table profiles" })).toBe(
      "Você não tem permissão para realizar esta ação."
    );
  });
});
