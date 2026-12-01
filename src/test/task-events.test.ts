import { describe, expect, it } from "vitest";
import { eventChange, eventTypeLabel, moveNeedsJustification } from "@/lib/task-events";

const ev = (p: Partial<Parameters<typeof eventChange>[0]>) => ({
  event_type: "status",
  from_value: null,
  to_value: null,
  from_label: null,
  to_label: null,
  ...p,
});

describe("justificativa ao trocar de sprint", () => {
  const today = new Date(2026, 11, 7);

  it("sempre exige ao sair de uma sprint (para outra ou para o backlog)", () => {
    expect(moveNeedsJustification("s1", { start_date: "2026-12-20" }, today)).toBe(true);
    expect(moveNeedsJustification("s1", null, today)).toBe(true);
  });

  it("do backlog: livre se a sprint não começou, exigida se já começou", () => {
    expect(moveNeedsJustification(null, { start_date: "2026-12-08" }, today)).toBe(false);
    expect(moveNeedsJustification(null, { start_date: "2026-12-07" }, today)).toBe(true);
    expect(moveNeedsJustification(null, { start_date: "2026-12-01" }, today)).toBe(true);
  });
});

describe("de → para das movimentações", () => {
  it("traduz coluna e prioridade", () => {
    expect(eventChange(ev({ event_type: "status", from_value: "backlog", to_value: "blocked" }))).toEqual({
      from: "A fazer",
      to: "Impedida",
    });
    expect(eventChange(ev({ event_type: "priority", from_value: "low", to_value: "critical" }))).toEqual({
      from: "Baixa",
      to: "Crítica",
    });
  });

  it("usa o nome da sprint e mostra tempo em minutos/horas", () => {
    expect(
      eventChange(ev({ event_type: "sprint", from_label: "Sprint 47", to_label: "Backlog do projeto" }))
    ).toEqual({ from: "Sprint 47", to: "Backlog do projeto" });
    expect(eventChange(ev({ event_type: "minutes", from_value: null, to_value: "150" }))).toEqual({
      from: "—",
      to: "2h 30min",
    });
  });

  it("descrição só diz que mudou; tipos têm nome", () => {
    expect(eventChange(ev({ event_type: "description", from_value: "a", to_value: "b" }))).toBeNull();
    expect(eventTypeLabel("sprint")).toBe("Sprint");
    expect(eventTypeLabel("deleted")).toBe("Exclusão");
  });
});
