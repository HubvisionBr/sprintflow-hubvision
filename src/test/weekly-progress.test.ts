import { describe, expect, it } from "vitest";
import {
  buildWeeklyProgress,
  formatWeeklyCaption,
  formatWeeklyText,
  pctWithTesting,
  pickPlanningForDay,
  pickWindowSprint,
  progressBar,
  progressFromStatuses,
  sprintAsOf,
  valueAt,
  weekMovement,
  weekNumberFromKey,
  weeklyPdfFileName,
  weeklyPeriod,
  type ChangeEvent,
  type ProgressSprint,
  type WeeklyItemRow,
} from "../../supabase/functions/team-reports/format";

// Sexta, 06/11/2026, 17:02 em Brasília.
const now = new Date("2026-11-06T20:02:00.000Z");
const week = weeklyPeriod(now);

describe("progressBar", () => {
  it("10 blocos, cada um vale 10%", () => {
    expect(progressBar(0)).toBe("░░░░░░░░░░");
    expect(progressBar(62)).toBe("▓▓▓▓▓▓░░░░");
    expect(progressBar(97)).toBe("▓▓▓▓▓▓▓▓▓░"); // 97% não parece 100%
    expect(progressBar(100)).toBe("▓▓▓▓▓▓▓▓▓▓");
    expect(progressBar(130)).toBe("▓▓▓▓▓▓▓▓▓▓");
  });
});

describe("weeklyPeriod", () => {
  it("sem planning: de segunda 00:00 (Brasília) até o envio", () => {
    expect(week.start.toISOString()).toBe("2026-11-02T03:00:00.000Z");
    expect(week.end.toISOString()).toBe(now.toISOString());
    expect([week.startDay, week.endDay]).toEqual(["2026-11-02", "2026-11-06"]);
    expect(week.fromPlanning).toBe(false);
    // Domingo ainda é a semana que começou na segunda anterior.
    const sunday = weeklyPeriod(new Date("2026-11-08T15:00:00.000Z"));
    expect(sunday.start.toISOString()).toBe("2026-11-02T03:00:00.000Z");
  });

  it("com planning: segue as datas dele, até agora ou até o fim do último dia", () => {
    const planning = { week_start: "2026-11-03", week_end: "2026-11-10", sprint_id: "s1" };
    const p = weeklyPeriod(now, planning);
    expect(p.start.toISOString()).toBe("2026-11-03T03:00:00.000Z");
    expect(p.end.toISOString()).toBe(now.toISOString());
    expect(p.fromPlanning).toBe(true);

    const short = { week_start: "2026-11-02", week_end: "2026-11-05", sprint_id: "s1" };
    const q = weeklyPeriod(now, short);
    expect(q.end.toISOString()).toBe("2026-11-06T03:00:00.000Z"); // quinta 24:00
    expect(q.endDay).toBe("2026-11-05");
    expect(formatWeeklyText({ periodStart: q.start, periodEnd: q.labelEnd, projects: [] })).toContain(
      "Semana 02/11 a 05/11"
    );
  });
});

describe("pickPlanningForDay", () => {
  it("fica com o planning da semana do envio (mesmo encerrado), não com o da semana seguinte", () => {
    const plannings = [
      { week_start: "2026-11-09", week_end: "2026-11-13", status: "active", sprint_id: "next" },
      { week_start: "2026-11-02", week_end: "2026-11-06", status: "closed", sprint_id: "this" },
    ];
    expect(pickPlanningForDay(plannings, now)?.sprint_id).toBe("this");
    expect(pickPlanningForDay(plannings.slice(0, 1), now)).toBeNull();
  });
});

const sprint = (id: string, start: string, end: string, extra: Partial<ProgressSprint> = {}): ProgressSprint => ({
  id,
  start_date: start,
  end_date: end,
  status: "active",
  ...extra,
});

describe("pickWindowSprint", () => {
  it("prefere a sprint do planning quando o projeto participa dela", () => {
    const list = [sprint("a", "2026-11-02", "2026-11-06"), sprint("b", "2026-11-03", "2026-11-30")];
    expect(pickWindowSprint(list, week, "a")?.id).toBe("a");
    expect(pickWindowSprint(list, week, "outra")?.id).toBe("b");
  });

  it("nunca pega uma sprint que começa depois do período; encerrada na semana vale", () => {
    const list = [
      sprint("futura", "2026-11-09", "2026-11-13"),
      sprint("da-semana", "2026-11-02", "2026-11-06", { status: "completed", finished_at: "2026-11-06T17:00:00.000Z" }),
      sprint("antiga", "2026-10-01", "2026-10-15"),
    ];
    expect(pickWindowSprint(list, week)?.id).toBe("da-semana");
    expect(pickWindowSprint([list[0], list[2]], week)).toBeNull();
  });

  it("entre várias, a que cobre o último dia do período", () => {
    const list = [sprint("terminou-terca", "2026-10-27", "2026-11-03"), sprint("comecou-quarta", "2026-11-04", "2026-11-10")];
    expect(pickWindowSprint(list, week)?.id).toBe("comecou-quarta");
  });
});

describe("sprintAsOf e valueAt", () => {
  it("sprint encerrada antes do envio vale no encerramento; aberta usa o status atual", () => {
    expect(sprintAsOf({ finished_at: "2026-11-06T17:00:00.000Z" }, week.end, now)?.toISOString()).toBe(
      "2026-11-06T17:00:00.000Z"
    );
    expect(sprintAsOf({ finished_at: null }, week.end, now)).toBeNull();
    const ended = new Date("2026-11-06T03:00:00.000Z");
    expect(sprintAsOf({ finished_at: null }, ended, now)?.toISOString()).toBe(ended.toISOString());
  });

  it("volta do valor atual pelo 'de' da primeira mudança depois do momento", () => {
    const at = new Date("2026-11-06T17:00:00.000Z");
    const events = [
      { at: "2026-11-05T12:00:00.000Z", from: "backlog" },
      { at: "2026-11-06T17:00:00.000Z", from: "s1" },
      { at: "2026-11-06T18:00:00.000Z", from: "s2" },
    ];
    expect(valueAt("s3", events, at)).toBe("s1");
    expect(valueAt("s3", [], at)).toBe("s3");
    expect(valueAt<string | null>("done", [{ at: "2026-11-06T18:00:00.000Z", from: null }], at)).toBeNull();
  });
});

describe("% com Testando valendo metade", () => {
  it("igual ao app: Concluído 1, Testando 0,5", () => {
    expect(pctWithTesting(1, 1, 4)).toBe(38);
    expect(pctWithTesting(0, 1, 4)).toBe(13);
    expect(pctWithTesting(0, 0, 4)).toBe(0);
    expect(pctWithTesting(4, 0, 4)).toBe(100);
    expect(pctWithTesting(0, 0, 0)).toBe(0);
  });

  it("100% só com tudo concluído", () => {
    expect(pctWithTesting(249, 1, 250)).toBe(99);
    expect(progressFromStatuses(["done", "testing", "in_progress", "backlog"])).toEqual({
      total: 4,
      done: 1,
      testing: 1,
      pct: 38,
    });
  });
});

describe("weekMovement", () => {
  it("entrega = chegou em Concluído e terminou o período lá; teste conta a entrada", () => {
    const e = (item_id: string, at: string, to: string) => ({ item_id, at, to });
    const m = weekMovement([
      e("a", "2026-11-03T12:00:00Z", "testing"),
      e("a", "2026-11-04T12:00:00Z", "done"),
      e("b", "2026-11-04T12:00:00Z", "done"),
      e("b", "2026-11-05T12:00:00Z", "in_progress"), // reaberta
      e("c", "2026-11-05T12:00:00Z", "testing"),
    ]);
    expect([...m.deliveries]).toEqual(["a"]);
    expect([...m.sentToTest].sort()).toEqual(["a", "c"]);
  });
});

describe("buildWeeklyProgress", () => {
  // Planning da semana seguinte finalizado na sexta às 14:00 (Brasília): a sprint da semana
  // foi encerrada e as pendências saíram dela (para a próxima sprint ou para o backlog).
  const closedAt = "2026-11-06T17:00:00.000Z";
  const s1 = sprint("s1", "2026-11-02", "2026-11-06", { status: "completed", finished_at: closedAt });
  const s2 = sprint("s2", "2026-11-09", "2026-11-13");
  const planning = { week_start: "2026-11-02", week_end: "2026-11-06", status: "closed", sprint_id: "s1" };
  const period = weeklyPeriod(now, planning);

  const items: WeeklyItemRow[] = [
    { id: "a", project_id: "p1", sprint_id: "s1", status: "done" },
    { id: "b", project_id: "p1", sprint_id: "s2", status: "in_progress" }, // levada para a próxima
    { id: "c", project_id: "p1", sprint_id: null, status: "testing" }, // voltou ao backlog
    { id: "d", project_id: "p1", sprint_id: "s2", status: "backlog" }, // nova, da semana seguinte
    { id: "e", project_id: "p2", sprint_id: null, status: "done" },
    { id: "f", project_id: "p3", sprint_id: "s9", status: "in_progress" },
  ];
  const statusEvents: ChangeEvent[] = [
    { item_id: "c", at: "2026-11-05T12:00:00.000Z", from: "in_progress", to: "testing" },
    { item_id: "a", at: "2026-11-04T12:00:00.000Z", from: "testing", to: "done" },
    { item_id: "d", at: "2026-11-06T17:00:00.000Z", from: null, to: "backlog" },
    { item_id: "e", at: "2026-11-05T12:00:00.000Z", from: "in_progress", to: "done" },
  ].sort((x, y) => x.at.localeCompare(y.at));
  const sprintEvents: ChangeEvent[] = [
    { item_id: "b", at: closedAt, from: "s1", to: "s2" },
    { item_id: "c", at: closedAt, from: "s1", to: null },
    { item_id: "d", at: closedAt, from: null, to: "s2" },
  ];

  const result = buildWeeklyProgress({
    projects: [
      { id: "p1", name: "Portal" },
      { id: "p2", name: "Sem Sprint" },
      { id: "p3", name: "Só Futura" },
    ],
    items,
    sprintsByProject: new Map([
      ["p1", [s1, s2]],
      ["p3", [sprint("s9", "2026-11-09", "2026-11-20")]],
    ]),
    planningSprintId: planning.sprint_id,
    period,
    now,
    statusEvents,
    sprintEvents,
  });

  it("usa a sprint da semana (não a futura) com as pendências que saíram no encerramento", () => {
    expect(result.projects).toEqual([
      { name: "Portal", sprint_id: "s1", total: 3, done: 1, testing: 1, pct: 50, deliveries: 1, sentToTest: 1 },
    ]);
  });

  it("projetos sem sprint no período ficam fora do %, só pelo nome", () => {
    expect(result.withoutSprint).toEqual(["Sem Sprint", "Só Futura"]);
  });

  it("sprint ainda aberta usa o status atual", () => {
    const open = buildWeeklyProgress({
      projects: [{ id: "p1", name: "Portal" }],
      items: [
        { id: "x", project_id: "p1", sprint_id: "s3", status: "done" },
        { id: "y", project_id: "p1", sprint_id: "s3", status: "testing" },
      ],
      sprintsByProject: new Map([["p1", [sprint("s3", "2026-11-02", "2026-11-13")]]]),
      planningSprintId: null,
      period: week,
      now,
      statusEvents: [],
      sprintEvents: [],
    });
    expect(open.projects[0]).toMatchObject({ total: 2, done: 1, testing: 1, pct: 75, deliveries: 0 });
  });
});

describe("formatWeeklyText", () => {
  it("progresso por projeto, em ordem alfabética, com as entregas da semana", () => {
    const text = formatWeeklyText({
      periodStart: week.start,
      periodEnd: week.labelEnd,
      projects: [
        { name: "Portal de Chamados", pct: 35, deliveries: 0 },
        { name: "Hora Point", pct: 62, deliveries: 3 },
        { name: "Régua V2", pct: 90, deliveries: 1 },
      ],
      withoutSprint: ["Site", "Hvideias"],
    });
    expect(text).toBe(
      [
        "*Time Inovação · Semana 02/11 a 06/11*",
        "",
        "*Hora Point*",
        "▓▓▓▓▓▓░░░░ 62% · 3 entregas na semana",
        "",
        "*Portal de Chamados*",
        "▓▓▓░░░░░░░ 35%",
        "",
        "*Régua V2*",
        "▓▓▓▓▓▓▓▓▓░ 90% · 1 entrega na semana",
        "",
        "Sem sprint na semana: Hvideias, Site",
      ].join("\n")
    );
    expect(text).not.toContain("-");
  });

  it("sem projetos marcados avisa", () => {
    const text = formatWeeklyText({ periodStart: week.start, periodEnd: week.labelEnd, projects: [] });
    expect(text).toContain("Nenhum projeto marcado para o relatório semanal.");
  });
});

describe("legenda e arquivo do PDF", () => {
  it("número da semana vem da chave do período", () => {
    expect(week.key).toBe("weekly:2026-W45");
    expect(weekNumberFromKey(week.key)).toBe(45);
    expect(weekNumberFromKey("daily:2026-11-06")).toBeNull();
  });

  it("legenda curta com as entregas (nunca variação negativa)", () => {
    const caption = formatWeeklyCaption({
      periodStart: week.start,
      periodEnd: week.labelEnd,
      weekNumber: 45,
      projects: [
        { pct: 87, deliveries: 4, sentToTest: 2 },
        { pct: 79, deliveries: 1, sentToTest: 0 },
        { pct: 36, deliveries: 0, sentToTest: 0 },
      ],
    });
    expect(caption).toBe(
      [
        "*Time Inovação · Acompanhamento semanal*",
        "Semana 45 · 02/11 a 06/11",
        "",
        "Progresso médio de 67% em 3 projetos; 5 entregas na semana, 2 enviadas para teste.",
        "O detalhe de cada projeto está no PDF.",
      ].join("\n")
    );
    const quiet = formatWeeklyCaption({ periodStart: week.start, periodEnd: week.labelEnd, weekNumber: 45, projects: [{ pct: 10, deliveries: 0 }] });
    expect(quiet).toContain("Progresso médio de 10% em 1 projeto.");
  });

  it("nome do arquivo com a semana do envio, sem barras", () => {
    expect(weeklyPdfFileName(week.start, week.labelEnd, 45)).toBe("Time Inovação - Semana 45 - 02-11 a 06-11.pdf");
    expect(weeklyPdfFileName(week.start, week.labelEnd, null)).toBe("Time Inovação - Semana 02-11 a 06-11.pdf");
  });
});
