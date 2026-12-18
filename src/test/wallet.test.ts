import { describe, expect, it } from "vitest";
import { gradeMonth, shopWindow, workDays, type MonthExtra } from "@/lib/wallet";
import type { TrophyTask } from "@/lib/sprint-trophies";
import type { Racer } from "@/lib/season-race";
import type { SeasonTitle } from "@/lib/season-titles";

const from = new Date("2026-12-01T03:00:00Z");
const to = new Date("2027-01-01T03:00:00Z");

let n = 0;
/** Atividade que passou pelo quadro: criada antes e concluída no dia `day`. */
function task(owner: string, day: string, extra: Partial<TrophyTask> = {}): TrophyTask {
  const at = `2026-12-${day}T15:00:00Z`;
  return {
    id: `t${++n}`,
    title: "x",
    status: "done",
    priority: "medium",
    difficulty_level: "medium",
    task_type: null,
    assignee_id: owner,
    user_id: owner,
    actual_hours: 1,
    depends_on_task_id: null,
    created_at: "2026-11-20T12:00:00Z",
    updated_at: at,
    completed_at: at,
    deadline: "2026-12-31",
    ...extra,
  };
}
const done = (tasks: TrophyTask[]) =>
  tasks.map((t) => ({ roadmap_item_id: t.id, user_id: t.assignee_id, created_at: t.completed_at! }));
const extra = (e: Partial<MonthExtra> = {}): MonthExtra => ({
  pending: [],
  active: [],
  entered_testing: 0,
  people: [
    { id: "ana", is_qa: false, created_at: "2026-01-01T00:00:00Z" },
    { id: "bia", is_qa: false, created_at: "2026-01-01T00:00:00Z" },
    { id: "qa", is_qa: true, created_at: "2026-01-01T00:00:00Z" },
  ],
  ...e,
});
const racer = (id: string, rank: number): Racer => ({ id, rank, points: 100 - rank, entries: [] });
const title = (id: string): SeasonTitle => ({
  id: "x",
  title: "x",
  icon: (() => null) as unknown as SeasonTitle["icon"],
  how: "",
  rule: "",
  winner: { id, value: 1, label: "", eligible: true },
  standings: [],
});

describe("dias úteis e janela da loja", () => {
  it("dezembro de 2026 tem 23 dias úteis", () => {
    expect(workDays(from, to)).toHaveLength(23);
  });
  it("a loja de janeiro de 2027 vai de 01/01 (sexta) a 29/01 (sexta)", () => {
    expect(shopWindow("2027-01")).toEqual({ first: "2027-01-01", last: "2027-01-29" });
  });
  it("a loja de fevereiro de 2027 vai de 01/02 a 26/02", () => {
    expect(shopWindow("2027-02")).toEqual({ first: "2027-02-01", last: "2027-02-26" });
  });
});

describe("nota do mês (moedas)", () => {
  it("quem tem poucas atividades e faz todas ganha a mesma entrega de quem tem muitas", () => {
    const few = Array.from({ length: 6 }, (_, i) => task("ana", String(2 + i).padStart(2, "0")));
    const many = Array.from({ length: 30 }, (_, i) => task("bia", String(2 + (i % 20)).padStart(2, "0")));
    const tasks = [...few, ...many];
    const g = gradeMonth({ tasks, completions: done(tasks), tests: [] }, extra(), from, to, [], []);
    expect(g.find((x) => x.id === "ana")!.delivery).toBe(100);
    expect(g.find((x) => x.id === "bia")!.delivery).toBe(100);
  });

  it("o que ficou para trás baixa a entrega", () => {
    const tasks = Array.from({ length: 8 }, (_, i) => task("ana", String(2 + i).padStart(2, "0")));
    const g = gradeMonth(
      { tasks, completions: done(tasks), tests: [] },
      extra({ pending: [{ owner: "ana", count: 2 }] }),
      from,
      to,
      [],
      [],
    );
    expect(g[0].delivery).toBe(80);
  });

  it("com menos de 5 itens a entrega vale no máximo 50", () => {
    const tasks = [task("ana", "02"), task("ana", "03")];
    const g = gradeMonth({ tasks, completions: done(tasks), tests: [] }, extra(), from, to, [], []);
    expect(g[0].delivery).toBe(50);
  });

  it("qualidade conta o prazo; constância conta os dias trabalhados", () => {
    const tasks = [
      task("ana", "02"),
      task("ana", "03"),
      task("ana", "04", { deadline: "2026-12-01" }),
      task("ana", "07"),
      task("ana", "08"),
    ];
    const g = gradeMonth({ tasks, completions: done(tasks), tests: [] }, extra(), from, to, [], [])[0];
    expect(g.quality).toBe(80);
    expect(g.detail.activeDays).toBe(5);
    expect(g.steady).toBe(Math.round((100 * 5) / 23));
  });

  it("bônus: pódio e títulos", () => {
    const tasks = Array.from({ length: 5 }, (_, i) => task("ana", String(2 + i).padStart(2, "0")));
    const g = gradeMonth(
      { tasks, completions: done(tasks), tests: [] },
      extra(),
      from,
      to,
      [racer("ana", 1)],
      [title("ana"), title("ana")],
    )[0];
    expect(g.bonus).toBe(140);
    expect(g.total).toBe(g.delivery + g.quality + g.steady + 140);
  });

  it("QA responde pelas atividades que entraram em teste e ganha qualidade por testar rápido", () => {
    const tests = Array.from({ length: 6 }, (_, i) => ({
      roadmap_item_id: `x${i}`,
      title: "x",
      user_id: "qa",
      created_at: `2026-12-${String(3 + i).padStart(2, "0")}T15:00:00Z`,
      entered_at: `2026-12-${String(2 + i).padStart(2, "0")}T15:00:00Z`,
    }));
    const g = gradeMonth({ tasks: [], completions: [], tests }, extra({ entered_testing: 8 }), from, to, [], [])[0];
    expect(g.id).toBe("qa");
    expect(g.delivery).toBe(75);
    expect(g.quality).toBe(100);
  });

  it("quem entrou no meio do mês conta só os dias úteis a partir da entrada", () => {
    const tasks = Array.from({ length: 5 }, (_, i) => task("ana", String(14 + i).padStart(2, "0")));
    const people = [{ id: "ana", is_qa: false, created_at: "2026-12-14T12:00:00Z" }];
    const g = gradeMonth({ tasks, completions: done(tasks), tests: [] }, extra({ people }), from, to, [], [])[0];
    expect(g.detail.workDays).toBe(14);
    expect(g.steady).toBe(Math.round((100 * 5) / 14));
  });
});
