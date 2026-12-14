import { describe, expect, it } from "vitest";
import { weekTotals } from "@/lib/my-week";

describe("números da minha semana", () => {
  it("soma estimado de todas, gasto só das concluídas e conta as não planejadas", () => {
    const t = weekTotals([
      { status: "done", estimated_minutes: 120, actual_minutes: 150 },
      { status: "in_progress", estimated_minutes: 60, actual_minutes: null },
      { status: "backlog", estimated_hours: 2, added_after_sprint_start: true },
      { status: "done", estimated_minutes: null, actual_hours: 1.5, added_after_sprint_start: true },
    ]);
    expect(t).toMatchObject({ total: 4, done: 2, estimated: 300, worked: 240, unplanned: 2 });
  });

  it("semana vazia", () => {
    expect(weekTotals([])).toEqual({ total: 0, done: 0, testing: 0, percent: 0, estimated: 0, worked: 0, unplanned: 0 });
  });
});
