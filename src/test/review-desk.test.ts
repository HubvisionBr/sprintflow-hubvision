import { describe, expect, it } from "vitest";
import { applyPatches, batchUpdates, changeSummary, groupDrafts, planDraftChange } from "@/lib/review-desk";

type D = Parameters<typeof planDraftChange>[0][number];
let n = 0;
const draft = (p: Partial<D> = {}): D => ({
  id: `d${++n}`,
  title: "Fazer algo",
  project_id: "A",
  assignee_id: "jean",
  estimated_minutes: 60,
  priority: "medium",
  decision: "include",
  kind: "new",
  source: "manual",
  review_status: "confirmed",
  ...p,
});
const names = new Map([
  ["A", "Alfa"],
  ["B", "Beta"],
  ["C", "Charlie"],
]);

describe("mesa de revisão: grupos", () => {
  it("segue a ordem da pauta, depois os fora da pauta e por último o projeto a definir", () => {
    const list = [draft({ project_id: null }), draft({ project_id: "C" }), draft({ project_id: "A" }), draft({ project_id: "B" })];
    const g = groupDrafts(list, ["B", "A"], names);
    expect(g.map((x) => [x.name, x.position])).toEqual([
      ["Beta", 1],
      ["Alfa", 2],
      ["Charlie", null],
      ["Projeto a definir", null],
    ]);
  });

  it("soma horas, conta sem tempo e pendências, e põe as pendentes no topo", () => {
    const ok = draft({ estimated_minutes: 120 });
    const noTime = draft({ estimated_minutes: null });
    const ai = draft({ source: "ai", review_status: "pending", estimated_minutes: 30 });
    const backlog = draft({ decision: "backlog", estimated_minutes: 999 });
    const [g] = groupDrafts([ok, noTime, ai, backlog], ["A"], names);
    expect(g.minutes).toBe(150);
    expect(g.withoutEstimate).toBe(1);
    expect(g.pending).toBe(1);
    expect(g.drafts[0].id).toBe(ai.id);
  });
});

describe("mesa de revisão: mudanças em lote", () => {
  it("mudar o responsável de uma sugestão da IA conta como revisada", () => {
    const ai = draft({ source: "ai", review_status: "pending" });
    const { updates } = planDraftChange([ai], { assignee_id: "ana" });
    expect(updates).toEqual([{ id: ai.id, patch: { assignee_id: "ana", review_status: "confirmed" } }]);
  });

  it("quem já está igual fica de fora; confirmar só mexe nas pendentes da IA", () => {
    const same = draft({ assignee_id: "ana" });
    const other = draft({ assignee_id: "jean" });
    expect(planDraftChange([same, other], { assignee_id: "ana" }).updates.map((u) => u.id)).toEqual([other.id]);
    const ai = draft({ source: "ai", review_status: "pending" });
    expect(planDraftChange([same, ai], { confirm: true }).updates).toEqual([{ id: ai.id, patch: { review_status: "confirmed" } }]);
  });

  it("tarefa que já existe não muda de projeto nem de título", () => {
    const fromBacklog = draft({ kind: "existing" });
    const fresh = draft();
    const r = planDraftChange([fromBacklog, fresh], { project_id: "B", estimated_minutes: 240 });
    expect(r.skippedFixed).toBe(1);
    expect(r.updates).toEqual([
      { id: fromBacklog.id, patch: { estimated_minutes: 240 } },
      { id: fresh.id, patch: { estimated_minutes: 240, project_id: "B" } },
    ]);
    expect(changeSummary(r.updates.length, r.skippedFixed)).toBe("2 atividades atualizadas. 1 tarefa que já existe manteve o projeto.");
  });

  it("tirar o tempo e deixar sem responsável também valem", () => {
    const d = draft();
    expect(planDraftChange([d], { estimated_minutes: null, assignee_id: null }).updates[0].patch).toEqual({ estimated_minutes: null, assignee_id: null });
  });

  it("junta as atualizações iguais numa chamada só e aplica na lista", () => {
    const a = draft({ source: "ai", review_status: "pending" });
    const b = draft();
    const c = draft();
    const { updates } = planDraftChange([a, b, c], { priority: "high" });
    const batches = batchUpdates(updates);
    expect(batches).toHaveLength(2);
    expect(batches.find((x) => x.ids.length === 2)?.ids).toEqual([b.id, c.id]);
    const after = applyPatches([a, b, c], updates);
    expect(after.map((x) => [x.priority, x.review_status])).toEqual([
      ["high", "confirmed"],
      ["high", "confirmed"],
      ["high", "confirmed"],
    ]);
  });
});
