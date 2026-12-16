import { describe, expect, it } from "vitest";
import { planOf, planText, weekPlanOf } from "@/lib/plan-origin";
import { weekTotals } from "@/lib/my-week";

describe("selo da origem", () => {
  it("banco sem o campo, ou atividade antiga, não mostra selo", () => {
    expect([planOf({}), planOf({ plan_origin: null }), planOf({ plan_origin: "outra" })]).toEqual([null, null, null]);
    expect([planOf({ plan_origin: "planned" }), planOf({ plan_origin: "unplanned" })]).toEqual(["planned", "unplanned"]);
  });

  it("na semana: antiga que entrou depois é 'antes do planning' e não conta como não planejada", () => {
    const old = { status: "backlog", added_after_sprint_start: true };
    expect(weekPlanOf(old)).toBe("unplanned");
    expect(weekPlanOf({ ...old, plan_origin: null })).toBe("before");
    expect(weekPlanOf({ ...old, plan_origin: "planned" })).toBe("planned");
    expect(weekPlanOf({ plan_origin: null })).toBeNull();
    expect(weekTotals([old, { ...old, plan_origin: null }, { ...old, plan_origin: "unplanned" }]).unplanned).toBe(2);
  });

  it("o texto diz quando nasceu, quem criou e quem corrigiu", () => {
    const at = new Date(2026, 11, 14, 10, 32).toISOString();
    expect(planText("unplanned", { createdAt: at, createdBy: "Ana" })).toBe(
      "Criada depois de finalizar o planning. Criada em 14/12 às 10:32 por Ana."
    );
    expect(planText("planned", { setAt: at, setBy: "Jean" })).toBe("Selo corrigido em 14/12 às 10:32 por Jean.");
  });
});
