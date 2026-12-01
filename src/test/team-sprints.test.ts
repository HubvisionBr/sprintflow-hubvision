import { describe, expect, it } from "vitest";
import {
  datesOverlap,
  findOverlaps,
  isStaleSprint,
  monthsAgoLabel,
  splitLateSprints,
  sprintPhase,
  timelineBars,
  type TeamSprint,
} from "@/lib/team-sprints";

const sprint = (p: Partial<TeamSprint>): TeamSprint => ({
  id: "x",
  title: "Sprint",
  goal: null,
  start_date: "2026-12-01",
  end_date: "2026-12-12",
  status: "active",
  finished_at: null,
  user_id: "u",
  project_id: "p1",
  project_ids: ["p1"],
  ...p,
});

describe("sobreposição de sprints", () => {
  it("datas que se tocam contam como cruzadas", () => {
    expect(datesOverlap("2026-12-01", "2026-12-12", "2026-12-12", "2026-12-20")).toBe(true);
    expect(datesOverlap("2026-12-01", "2026-12-12", "2026-12-13", "2026-12-20")).toBe(false);
  });

  const others = [
    sprint({ id: "a", title: "Sprint 47", project_ids: ["p1", "p2"], start_date: "2026-12-05", end_date: "2026-12-15" }),
    sprint({ id: "b", title: "Sprint X", project_ids: ["p3"], start_date: "2026-12-10", end_date: "2026-12-20" }),
    sprint({ id: "c", title: "Antiga", project_ids: ["p1"], status: "completed", start_date: "2026-12-01", end_date: "2026-12-30" }),
    sprint({ id: "d", title: "Depois", project_ids: ["p1"], start_date: "2027-01-05", end_date: "2027-01-15" }),
  ];

  it("separa mesmo projeto (forte) de só datas (fraco) e ignora encerradas", () => {
    const r = findOverlaps({ start_date: "2026-12-08", end_date: "2026-12-18", project_ids: ["p2", "p9"] }, others);
    expect(r.strong.map((o) => o.sprint.id)).toEqual(["a"]);
    expect(r.strong[0].sharedProjectIds).toEqual(["p2"]);
    expect(r.weak.map((o) => o.sprint.id)).toEqual(["b"]);
  });

  it("não compara a sprint com ela mesma e ignora datas inválidas", () => {
    const self = others[0];
    expect(findOverlaps(self, [self]).strong).toEqual([]);
    expect(findOverlaps({ start_date: "2026-12-20", end_date: "2026-12-10", project_ids: ["p1"] }, others).strong).toEqual([]);
  });
});

describe("situação e linha do tempo", () => {
  const today = new Date(2026, 11, 10);

  it("planejada, em andamento, prazo vencido e encerrada", () => {
    expect(sprintPhase(sprint({ start_date: "2026-12-11", end_date: "2026-12-20" }), today)).toBe("planned");
    expect(sprintPhase(sprint({ start_date: "2026-12-01", end_date: "2026-12-10" }), today)).toBe("running");
    expect(sprintPhase(sprint({ start_date: "2026-11-01", end_date: "2026-12-09" }), today)).toBe("late");
    expect(sprintPhase(sprint({ status: "completed" }), today)).toBe("closed");
  });

  it("posiciona as barras do início mais cedo ao fim mais tarde", () => {
    const { bars } = timelineBars([
      sprint({ id: "a", start_date: "2026-12-01", end_date: "2026-12-10" }),
      sprint({ id: "b", start_date: "2026-12-11", end_date: "2026-12-20" }),
    ]);
    expect(bars[0]).toMatchObject({ left: 0, width: 50 });
    expect(bars[1]).toMatchObject({ left: 50, width: 50 });
  });
});

import { conflictsByProject, daysSinceEnd } from "@/lib/team-sprints";

describe("alertas da tela de sprints", () => {
  const today = new Date(2026, 11, 1);
  const list = [
    // Esquecidas (vencidas): não entram nas sobreposições.
    sprint({ id: "v1", project_ids: ["hv"], start_date: "2026-08-08", end_date: "2026-08-08" }),
    sprint({ id: "v2", project_ids: ["hv"], start_date: "2026-08-08", end_date: "2026-08-08" }),
    // Em andamento com o mesmo projeto.
    sprint({ id: "a", project_ids: ["hp"], start_date: "2026-11-30", end_date: "2026-12-04" }),
    sprint({ id: "b", project_ids: ["hp", "x"], start_date: "2026-11-30", end_date: "2026-12-04" }),
    sprint({ id: "c", project_ids: ["x"], start_date: "2026-12-10", end_date: "2026-12-20" }),
  ];

  it("agrupa por projeto e ignora sprints vencidas", () => {
    const r = conflictsByProject(list, today);
    expect(r).toHaveLength(1);
    expect(r[0].projectId).toBe("hp");
    expect(r[0].sprints.map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("conta os dias desde o fim", () => {
    expect(daysSinceEnd({ end_date: "2026-11-21" }, today)).toBe(10);
    expect(daysSinceEnd({ end_date: "2026-12-05" }, today)).toBe(0);
  });
});

describe("sprints antigas para revisar", () => {
  const today = new Date(2026, 11, 1); // 01/12/2026
  const late = (id: string, end: string, extra: Partial<TeamSprint> = {}) =>
    sprint({ id, title: id, start_date: "2026-01-01", end_date: end, ...extra });

  it("antiga = prazo vencido há mais de N meses", () => {
    expect(isStaleSprint(late("a", "2026-08-08"), 3, today)).toBe(true);
    expect(isStaleSprint(late("b", "2026-09-01"), 3, today)).toBe(false); // exatamente 3 meses: ainda não
    expect(isStaleSprint(late("c", "2026-08-31"), 3, today)).toBe(true);
    expect(isStaleSprint(late("d", "2026-08-08"), 6, today)).toBe(false);
  });

  it("encerrada ou mantida não entra na revisão", () => {
    expect(isStaleSprint(late("a", "2026-08-08", { status: "completed" }), 3, today)).toBe(false);
    expect(isStaleSprint(late("a", "2026-08-08", { review_kept_at: "2026-11-30T10:00:00Z" }), 3, today)).toBe(false);
  });

  it("separa vencidas recentes das antigas, sem repetir", () => {
    const list = [
      late("velha", "2026-05-10"),
      late("recente", "2026-11-20"),
      late("mantida", "2026-04-01", { review_kept_at: "2026-11-30T10:00:00Z" }),
      sprint({ id: "andando", start_date: "2026-11-25", end_date: "2026-12-10" }),
      late("mais-velha", "2026-02-01"),
    ];
    const { recent, stale } = splitLateSprints(list, 3, today);
    expect(stale.map((s) => s.id)).toEqual(["mais-velha", "velha"]);
    expect(recent.map((s) => s.id)).toEqual(["recente", "mantida"]);
  });

  it("texto de quanto tempo faz", () => {
    expect(monthsAgoLabel("2026-08-08", today)).toBe("há 4 meses");
    expect(monthsAgoLabel("2026-11-01", today)).toBe("há 1 mês");
    expect(monthsAgoLabel("2025-10-01", today)).toBe("há 1 ano e 2 meses");
    expect(monthsAgoLabel("2024-12-01", today)).toBe("há 2 anos");
  });
});
