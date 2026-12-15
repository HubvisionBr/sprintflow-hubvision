import { describe, expect, it } from "vitest";
import type { TrophyTask } from "@/lib/sprint-trophies";
import { isPodiumWeek, scoreSeason, type QaTest } from "@/lib/season-race";

const from = new Date("2026-12-01T00:00:00-03:00");
const to = new Date("2027-01-01T00:00:00-03:00");

const task = (id: string, over: Partial<TrophyTask> = {}): TrophyTask => ({
  id,
  title: `Tarefa ${id}`,
  status: "done",
  priority: "medium",
  difficulty_level: "medium",
  task_type: null,
  assignee_id: "ana",
  user_id: "ana",
  actual_hours: null,
  depends_on_task_id: null,
  created_at: "2026-12-01T09:00:00-03:00",
  updated_at: "2026-12-20T12:00:00-03:00",
  completed_at: "2026-12-10T12:00:00-03:00",
  ...over,
});
/** Passou pelo quadro: há o registro de quando chegou em "Concluído". */
const completionsOf = (tasks: TrophyTask[]) =>
  tasks.map((t) => ({ roadmap_item_id: t.id, user_id: t.assignee_id, created_at: t.completed_at! }));
const points = (tasks: TrophyTask[], tests: QaTest[] = []) =>
  Object.fromEntries(scoreSeason(tasks, completionsOf(tasks), tests, from, to).map((r) => [r.id, r.points]));

describe("scoreSeason", () => {
  it("vale pela dificuldade; sem dificuldade vale como fácil", () => {
    expect(points([task("1", { difficulty_level: "easy" })])).toEqual({ ana: 10 });
    expect(points([task("1")])).toEqual({ ana: 20 });
    expect(points([task("1", { difficulty_level: "hard" })])).toEqual({ ana: 40 });
    expect(points([task("1", { difficulty_level: null })])).toEqual({ ana: 10 });
  });

  it("soma aprovada de primeira e no prazo", () => {
    const ok = { qa_approved_at: "2026-12-10T12:00:00-03:00", qa_approved_by: "qa", qa_reject_count: 0 };
    expect(points([task("1", { ...ok, deadline: "2026-12-10" })])).toEqual({ ana: 35 });
    expect(points([task("1", { ...ok, qa_reject_count: 1, deadline: "2026-12-09" })])).toEqual({ ana: 20 });
  });

  it("não dá bônus a quem aprova a própria atividade", () => {
    expect(points([task("1", { qa_approved_at: "2026-12-10T12:00:00-03:00", qa_approved_by: "ana" })])).toEqual({ ana: 20 });
  });

  it("o prazo vai até o fim do dia de Brasília", () => {
    expect(points([task("1", { completed_at: "2026-12-11T02:30:00Z", deadline: "2026-12-10" })])).toEqual({ ana: 25 });
  });

  it("registradas já prontas valem 5, só 4 por dia", () => {
    const at = "2026-12-10T12:00:00-03:00";
    const many = Array.from({ length: 7 }, (_, i) => task(String(i), { created_at: at, completed_at: at, difficulty_level: "hard" }));
    expect(points(many)).toEqual({ ana: 20 });
  });

  it("tarefa que nasceu concluída e foi editada depois segue valendo como registrada", () => {
    expect(scoreSeason([task("1", { completed_at: null })], [], [], from, to)[0].points).toBe(5);
  });

  it("só 4 fáceis por dia pontuam, e o dia seguinte conta de novo", () => {
    const many = Array.from({ length: 6 }, (_, i) => task(String(i), { difficulty_level: "easy" }));
    const next = task("x", { difficulty_level: "easy", completed_at: "2026-12-11T12:00:00-03:00" });
    expect(points([...many, next])).toEqual({ ana: 50 });
  });

  it("usa a data de conclusão, não a da última edição", () => {
    expect(points([task("1", { completed_at: "2026-11-20T12:00:00-03:00" })])).toEqual({});
  });

  it("o QA pontua por testar", () => {
    const test: QaTest = { roadmap_item_id: "1", title: "Tarefa 1", user_id: "qa", created_at: "2026-12-10T12:00:00-03:00" };
    expect(points([task("1")], [test])).toEqual({ ana: 20, qa: 5 });
  });

  it("empate divide a posição", () => {
    const list = [task("1"), task("2", { assignee_id: "bia" }), task("3", { assignee_id: "caio", difficulty_level: "easy" })];
    expect(scoreSeason(list, completionsOf(list), [], from, to).map((r) => [r.id, r.rank])).toEqual([["ana", 1], ["bia", 1], ["caio", 3]]);
  });
});

it("o pódio fica em festa do dia 1 ao dia 7", () => {
  expect(isPodiumWeek(new Date(2027, 0, 1))).toBe(true);
  expect(isPodiumWeek(new Date(2027, 0, 7))).toBe(true);
  expect(isPodiumWeek(new Date(2027, 0, 8))).toBe(false);
});
