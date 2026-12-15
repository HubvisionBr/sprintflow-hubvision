import { describe, expect, it } from "vitest";
import { scoreSeason } from "@/lib/season-race";
import { seasonTitles, TITLES_PER_PERSON, type SeasonData } from "@/lib/season-titles";
import type { TrophyTask } from "@/lib/sprint-trophies";

const from = new Date("2026-12-01T00:00:00-03:00");
const to = new Date("2027-01-01T00:00:00-03:00");
const november = new Date("2026-11-01T00:00:00-03:00");

let n = 0;
const task = (assignee_id: string, day: number, over: Partial<TrophyTask> = {}): TrophyTask => ({
  id: `t${++n}`,
  title: "Tarefa",
  status: "done",
  priority: "medium",
  difficulty_level: "easy",
  task_type: null,
  assignee_id,
  user_id: assignee_id,
  actual_hours: null,
  depends_on_task_id: null,
  created_at: "2026-11-01T09:00:00-03:00",
  updated_at: "2026-12-20T12:00:00-03:00",
  completed_at: `2026-12-${String(day).padStart(2, "0")}T12:00:00-03:00`,
  ...over,
});

function titles(over: Partial<SeasonData>) {
  const tasks = over.tasks ?? [];
  const data: SeasonData = {
    tests: [],
    completions: tasks.map((t) => ({ roadmap_item_id: t.id, user_id: t.assignee_id, created_at: t.completed_at! })),
    ...over,
    tasks,
  };
  const race = (a: Date, b: Date) => scoreSeason(data.tasks, data.completions, data.tests, a, b);
  const list = seasonTitles(data, from, to, race(from, to), race(november, from));
  return Object.fromEntries(list.map((t) => [t.id, t]));
}

describe("seasonTitles", () => {
  it("a lista é sempre a mesma, com ou sem vencedor", () => {
    const t = titles({});
    expect(Object.keys(t)).toHaveLength(8);
    expect(Object.values(t).every((x) => x.winner === null)).toBe(true);
  });

  it("prazo ganha pela porcentagem, não pela quantidade, e pede o mínimo", () => {
    const late = { deadline: "2026-12-01" };
    const ok = { deadline: "2026-12-31" };
    const t = titles({
      tasks: [
        ...Array.from({ length: 5 }, () => task("ana", 10, ok)),
        ...Array.from({ length: 9 }, () => task("bia", 10, ok)),
        task("bia", 10, late),
        task("caio", 10, ok),
      ],
    });
    expect(t["palavra-cumprida"].winner).toMatchObject({ id: "ana", label: "100% de 5" });
    expect(t["palavra-cumprida"].standings.map((s) => [s.id, s.eligible])).toEqual([["ana", true], ["bia", true], ["caio", false]]);
  });

  it("quem testa disputa Guardião da Qualidade e Constante", () => {
    const tests = [9, 10, 11].map((d) => ({
      roadmap_item_id: `q${d}`,
      title: "x",
      user_id: "qa",
      created_at: `2026-12-${String(d).padStart(2, "0")}T12:00:00-03:00`,
      entered_at: `2026-12-${String(d).padStart(2, "0")}T09:00:00-03:00`,
    }));
    const t = titles({ tests });
    expect(t["guardiao-da-qualidade"].winner).toMatchObject({ id: "qa", label: "3 testes" });
    expect(t.constante.winner).toMatchObject({ id: "qa", label: "3 dias" });
  });

  it("encontrar e corrigir o mesmo bug conta uma vez", () => {
    const bug = task("ana", 10, { kind: "bug" });
    const t = titles({ tasks: [bug], bugs: [{ id: bug.id, user_id: "ana", created_at: bug.completed_at! }] });
    expect(t["caca-bugs"].winner?.label).toBe("1 bug");
  });

  it("cada pessoa leva até dois; o seguinte passa para quem vem atrás", () => {
    const all = { difficulty_level: "hard", kind: "bug", deadline: "2026-12-31", task_type: "FE", project_id: "p" };
    const t = titles({
      tasks: [
        ...[8, 9, 10, 11, 14].flatMap((d) => [task("ana", d, all), task("ana", d, { ...all, project_id: "p2" })]),
        ...[8, 9, 10].map((d) => task("bia", d, { ...all, deadline: null })),
      ],
    });
    const won = Object.values(t).filter((x) => x.winner?.id === "ana");
    expect(won).toHaveLength(TITLES_PER_PERSON);
    expect(t["caca-bugs"].standings[0].id).toBe("ana");
    expect(t["caca-bugs"].winner?.id).toBe("bia");
  });
});
