import { describe, expect, it } from "vitest";
import { endAfterWeeks, fitNeighbors } from "@/lib/planning";
import {
  BUCKETS,
  NO_FILTERS,
  startFilters,
  countPlans,
  bucketOf,
  byProject,
  countBuckets,
  dayProgress,
  defaultSprint,
  filterScope,
  plannedProgress,
  sprintDays,
  sprintHours,
  sprintPace,
  type ManagerItem,
  type ManagerSprint,
} from "@/lib/manager";

const item = (p: Partial<ManagerItem>): ManagerItem => ({
  id: Math.random().toString(),
  title: "Tela",
  status: "backlog",
  priority: "medium",
  kind: null,
  task_number: 1,
  task_prefix: "HPT",
  project_id: "p1",
  project_name: "HoraPoint",
  assignee_id: "ana",
  assignee_name: "Ana",
  assignee_avatar_url: null,
  estimated_minutes: null,
  actual_minutes: null,
  completed_at: null,
  status_changed_at: null,
  due_date: null,
  qa_reject_count: 0,
  planned: true,
  origin: "sprint",
  carried: false,
  ...p,
});

const sprint: ManagerSprint = {
  id: "s",
  number: 1,
  week_start: "2026-12-11",
  week_end: "2026-12-24",
  status: "active",
  days_off_dates: [],
  goal: null,
  items: [],
  people: [
    { id: "ana", work_minutes_per_day: 480, work_days: [1, 2, 3, 4, 5], available_minutes: null },
    { id: "bia", work_minutes_per_day: 360, work_days: [1, 2, 3, 4, 5], available_minutes: 600 },
  ],
};

describe("cards do gestor", () => {
  it("cada atividade cai em um card só e a soma fecha", () => {
    const items = [
      item({}),
      item({ status: "in_progress" }),
      item({ status: "in_progress", qa_reject_count: 2 }),
      item({ status: "testing", qa_reject_count: 1 }),
      item({ status: "blocked" }),
      item({ status: "done", qa_reject_count: 1 }),
      item({ status: "done", carried: true }),
    ];
    const c = countBuckets(items);
    expect(c).toEqual({ backlog: 2, in_progress: 1, testing: 1, blocked: 1, rejected: 1, done: 1 });
    expect(BUCKETS.reduce((n, b) => n + c[b], 0)).toBe(items.length);
    expect(bucketOf({ status: "outro", qa_reject_count: 0, carried: false })).toBe("backlog");
  });

  it("extras não enchem a barra das planejadas", () => {
    const items = [item({ status: "done" }), item({}), item({ status: "done", planned: false, origin: "unplanned" })];
    expect(plannedProgress(items)).toEqual({ total: 2, done: 1, testing: 0, percent: 50 });
  });
});

describe("dias da sprint", () => {
  it("11 a 24/12 tem 10 dias úteis e 16/12 é o 4º", () => {
    expect(dayProgress(sprint, "2026-12-16")).toEqual({ total: 10, current: 4, finished: 3, left: 6, percent: 40 });
    expect(dayProgress(sprint, "2026-12-12")).toMatchObject({ current: 1, finished: 1 });
    expect(dayProgress(sprint, "2026-12-10")).toMatchObject({ current: 0, finished: 0 });
    expect(dayProgress(sprint, "2027-01-04")).toMatchObject({ current: 10, finished: 10, left: 0 });
  });

  it("sábado só aparece se houve entrega", () => {
    const days = sprintDays(sprint, [item({ status: "done", completed_at: "2026-12-12T15:00:00Z" })], "2026-12-16");
    expect(days).toHaveLength(11);
    expect(days[1]).toEqual({ date: "2026-12-12", work: false, state: "past", done: 1, added: 0 });
    expect(days.find((d) => d.state === "today")?.date).toBe("2026-12-16");
  });

  it("ritmo compara com os dias que passaram", () => {
    const at = (done: number, day = "2026-12-16") => sprintPace(sprint, { done, total: 40 }, day).tone;
    expect([at(11), at(12), at(15), at(16)]).toEqual(["behind", "ok", "ok", "ahead"]);
    expect(at(0, "2026-12-11")).toBe("ok");
    expect(at(39, "2026-12-28")).toBe("behind");
    expect(at(40, "2026-12-28")).toBe("ahead");
    expect(sprintPace(sprint, { done: 0, total: 0 }, "2026-12-16").tone).toBe("none");
  });
});

describe("filtros, projetos e horas", () => {
  const items = [
    item({ status: "done", completed_at: "2026-12-15T15:00:00Z", actual_minutes: 60 }),
    item({ project_id: "p2", project_name: "Portal", planned: false, origin: "unplanned", created_at: "2026-12-14T15:00:00Z", assignee_id: null, title: "Relatório" }),
  ];

  it("filtra por origem, pessoa, dia e busca sem acento", () => {
    const f = (p: object) => filterScope(items, { ...NO_FILTERS, ...p }).length;
    expect([f({}), f({ scope: "planned" }), f({ scope: "unplanned" }), f({ personId: "none" })]).toEqual([2, 1, 1, 1]);
    expect([f({ day: "2026-12-15" }), f({ day: "2026-12-16" }), f({ search: "relatorio" }), f({ search: "hpt-1" })]).toEqual([1, 0, 1, 2]);
  });

  it("separa antes do planning das não planejadas, que aparecem no dia em que nasceram", () => {
    const list = [...items, item({ planned: false, origin: "before", created_at: "2026-12-15T15:00:00Z" })];
    expect(countPlans(list)).toEqual({ planned: 1, unplanned: 1, before: 1 });
    const f = (p: object) => filterScope(list, { ...NO_FILTERS, ...p }).length;
    expect([f({ scope: "unplanned" }), f({ scope: "before" }), f({ added: "2026-12-14" }), f({ added: "2026-12-15" })]).toEqual([1, 1, 1, 0]);
    expect(sprintDays(sprint, list, "2026-12-16").filter((d) => d.added).map((d) => [d.date, d.added])).toEqual([["2026-12-14", 1]]);
  });

  it("abre nas planejadas ou, se não houver nenhuma, em todas", () => {
    expect(startFilters(items)).toEqual({ ...NO_FILTERS, scope: "planned" });
    expect(startFilters([items[1]])).toEqual(NO_FILTERS);
  });

  it("separa por projeto", () => {
    expect(byProject(items).map((p) => [p.name, p.total, p.planned, p.percent])).toEqual([
      ["HoraPoint", 1, 1, 100],
      ["Portal", 1, 0, 0],
    ]);
  });

  it("horas: usa o ajuste do planning e não conta o que passou para a próxima sprint", () => {
    const h = sprintHours({ ...sprint, items: [...items, item({ status: "done", carried: true, actual_minutes: 500 })] });
    expect(h).toMatchObject({ available: 4800 + 600, estimated: 0, withEstimate: 0, spent: 60, spentPlanned: 60, done: 1, doneWithoutTime: 0 });
  });

  it("abre na sprint em andamento", () => {
    const s = (id: string, status: string) => ({ id, number: null, week_start: "", week_end: "", status, total: 0, done: 0 });
    expect(defaultSprint([s("a", "closed"), s("b", "active")])?.id).toBe("b");
    expect(defaultSprint([s("a", "closed")])?.id).toBe("a");
    expect(defaultSprint([])).toBeNull();
  });
});

describe("editar datas ajustando o vizinho", () => {
  const plannings = [
    { id: "a", week_start: "2026-12-07", week_end: "2026-12-11" },
    { id: "b", week_start: "2026-12-14", week_end: "2026-12-18" },
    { id: "c", week_start: "2026-12-28", week_end: "2027-01-01" },
  ];

  it("encurta o anterior, empurra o seguinte e recusa engolir um planning", () => {
    const fit = (s: string, e: string) => fitNeighbors(plannings, s, e, "b")?.map((f) => [f.planning.id, f.start, f.end]) ?? null;
    expect(fit("2026-12-11", "2026-12-24")).toEqual([["a", "2026-12-07", "2026-12-10"]]);
    expect(fit("2026-12-14", "2026-12-28")).toEqual([["c", "2026-12-29", "2027-01-01"]]);
    expect(fit("2026-12-14", "2026-12-24")).toEqual([]);
    expect(fit("2026-12-07", "2026-12-24")).toBeNull();
  });

  it("atalhos de semanas não terminam no fim de semana", () => {
    expect(endAfterWeeks("2026-12-14", 1)).toBe("2026-12-18");
    expect(endAfterWeeks("2026-12-11", 2)).toBe("2026-12-24");
  });
});
