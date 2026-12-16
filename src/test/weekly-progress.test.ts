import { describe, expect, it } from "vitest";
import {
  buildWeeklyReport,
  donePct,
  forecastWeeks,
  formatWeeklyCaption,
  formatWeeklyText,
  outlook,
  pctWithTesting,
  pickWindowSprint,
  progressBar,
  valueAt,
  weekNumberFromKey,
  weeklyContentFor,
  weeklyPdfFileName,
  weeklyWindow,
  type ChangeEvent,
  type ProgressSprint,
  type WeeklyItemRow,
} from "../../supabase/functions/team-reports/format";
import { phrasesQuestion, readPhrases } from "../../supabase/functions/team-reports/phrases";

// Sexta, 06/11/2026, 18:02 em Brasília: a hora do envio.
const now = new Date("2026-11-06T21:02:00.000Z");
const week = weeklyWindow(now, [5], 18);

describe("weeklyWindow", () => {
  it("no envio, vai de sexta 18h a sexta 18h", () => {
    expect(week.start.toISOString()).toBe("2026-10-30T21:00:00.000Z");
    expect(week.end.toISOString()).toBe("2026-11-06T21:00:00.000Z");
    expect(week.closed).toBe(true);
    expect(week.key).toBe("weekly:2026-W45");
    expect(formatWeeklyText({ periodStart: week.labelStart, periodEnd: week.labelEnd, projects: [] })).toContain(
      "Semana 02/11 a 06/11"
    );
  });

  it("semanas seguidas não se sobrepõem nem deixam buraco", () => {
    const next = weeklyWindow(new Date("2026-11-13T21:02:00.000Z"), [5], 18);
    expect(next.start.toISOString()).toBe(week.end.toISOString());
  });

  it("durante a semana mostra a parcial, com a mesma chave do envio de sexta", () => {
    const wed = weeklyWindow(new Date("2026-11-04T15:00:00.000Z"), [5], 18);
    expect(wed.closed).toBe(false);
    expect(wed.start.toISOString()).toBe(week.start.toISOString());
    expect(wed.end.toISOString()).toBe("2026-11-04T15:00:00.000Z");
    expect(wed.key).toBe(week.key);
  });

  it("sexta antes das 18h ainda é parcial; no fim de semana segue a semana que fechou", () => {
    expect(weeklyWindow(new Date("2026-11-06T20:59:00.000Z"), [5], 18)).toMatchObject({ closed: false, key: week.key });
    const sunday = weeklyWindow(new Date("2026-11-08T15:00:00.000Z"), [5], 18);
    expect(sunday.end.toISOString()).toBe(week.end.toISOString());
    const monday = weeklyWindow(new Date("2026-11-09T12:00:00.000Z"), [5], 18);
    expect(monday).toMatchObject({ closed: false, key: "weekly:2026-W46" });
  });
});

const sprint = (id: string, start: string, end: string, extra: Partial<ProgressSprint> = {}): ProgressSprint => ({
  id,
  start_date: start,
  end_date: end,
  status: "active",
  ...extra,
});

describe("pickWindowSprint (resumo do dono)", () => {
  const days = { startDay: "2026-11-02", endDay: "2026-11-06" };

  it("prefere a sprint do planning quando o projeto participa dela", () => {
    const list = [sprint("a", "2026-11-02", "2026-11-06"), sprint("b", "2026-11-03", "2026-11-30")];
    expect(pickWindowSprint(list, days, "a")?.id).toBe("a");
    expect(pickWindowSprint(list, days, "outra")?.id).toBe("b");
  });

  it("nunca pega uma sprint que começa depois do período", () => {
    const list = [sprint("futura", "2026-11-09", "2026-11-13"), sprint("antiga", "2026-10-01", "2026-10-15")];
    expect(pickWindowSprint(list, days)).toBeNull();
    expect(pickWindowSprint([...list, sprint("da-semana", "2026-11-04", "2026-11-10")], days)?.id).toBe("da-semana");
  });
});

describe("valueAt", () => {
  it("volta do valor atual pelo 'de' da primeira mudança depois do momento", () => {
    const at = new Date("2026-11-06T17:00:00.000Z");
    const events = [
      { at: "2026-11-05T12:00:00.000Z", from: "backlog" },
      { at: "2026-11-06T18:00:00.000Z", from: "in_progress" },
    ];
    expect(valueAt("done", events, at)).toBe("in_progress");
    expect(valueAt("done", [], at)).toBe("done");
    expect(valueAt<string | null>("done", [{ at: "2026-11-06T18:00:00.000Z", from: null }], at)).toBeNull();
  });
});

describe("percentuais e previsão", () => {
  it("100% só com tudo concluído, 0% só sem nada", () => {
    expect(donePct(249, 250)).toBe(99);
    expect(donePct(1, 400)).toBe(1);
    expect(donePct(4, 4)).toBe(100);
    expect(donePct(0, 0)).toBe(0);
    expect(pctWithTesting(1, 1, 4)).toBe(38); // resumo do dono: Testando vale metade
    expect(progressBar(97)).toBe("▓▓▓▓▓▓▓▓▓░");
  });

  it("previsão pelo ritmo das últimas semanas, só com base suficiente", () => {
    expect(forecastWeeks(13, [24, 8, 0, 4])).toBe(2); // 9 por semana
    expect(forecastWeeks(6, [26, 0, 0, 0])).toBeNull(); // só uma semana com entrega
    expect(forecastWeeks(0, [5, 5, 5, 5])).toBeNull();
    expect(forecastWeeks(200, [1, 1, 0, 0])).toBeNull(); // longe demais para prometer
  });

  it("o que falta, em palavras", () => {
    expect(outlook({ remaining: 13, forecastWeeks: 2 })).toBe("Faltam 13 atividades, cerca de 2 semanas no ritmo atual");
    expect(outlook({ remaining: 1, forecastWeeks: null })).toBe("Falta 1 atividade");
    expect(outlook({ remaining: 0 })).toBe("Tudo que estava planejado foi entregue");
  });
});

describe("buildWeeklyReport", () => {
  const item = (id: string, project_id: string, status: string): WeeklyItemRow => ({ id, project_id, title: `T-${id}`, status });
  const ev = (item_id: string, at: string, from: string | null, to: string): ChangeEvent => ({ item_id, at, from, to });

  const result = buildWeeklyReport({
    period: week,
    projects: [
      { id: "p1", name: "Portal" },
      { id: "p2", name: "Parado" },
      { id: "p3", name: "Só começou" },
      { id: "p4", name: "Demandas", project_type: "log" },
    ],
    items: [
      item("a", "p1", "done"), // entregue na semana
      item("b", "p1", "done"), // entregue na semana anterior
      item("c", "p1", "in_progress"),
      item("d", "p1", "done"), // concluída depois das 18h de sexta: fica para a próxima
      item("e", "p1", "backlog"), // criada depois do período
      item("f", "p1", "done"), // já estava pronta; reaberta e concluída de novo
      item("g", "p2", "done"),
      item("h", "p3", "in_progress"),
      item("i", "p4", "done"),
      item("j", "p4", "done"),
    ],
    statusEvents: [
      ev("b", "2026-10-28T12:00:00.000Z", "in_progress", "done"),
      ev("i", "2026-10-30T21:30:00.000Z", null, "done"), // sexta passada, depois das 18h
      ev("j", "2026-11-03T12:00:00.000Z", null, "done"),
      ev("h", "2026-11-03T12:00:00.000Z", "backlog", "in_progress"),
      ev("f", "2026-11-03T13:00:00.000Z", "done", "in_progress"),
      ev("a", "2026-11-04T12:00:00.000Z", "in_progress", "done"),
      ev("f", "2026-11-04T13:00:00.000Z", "in_progress", "done"),
      ev("d", "2026-11-06T21:01:00.000Z", "in_progress", "done"),
      ev("e", "2026-11-06T21:01:30.000Z", null, "backlog"),
    ],
  });

  it("entra sozinho todo projeto com entrega, do que mais entregou para o que menos entregou", () => {
    expect(result.projects.map((p) => [p.name, p.deliveries])).toEqual([
      ["Demandas", 2],
      ["Portal", 1],
    ]);
    expect(result.deliveries).toBe(3);
    expect(result.previousDeliveries).toBe(1);
  });

  it("% do projeto inteiro no fechamento, com o avanço da semana", () => {
    // No fechamento: a, b, f prontas de a, b, c, d, f.
    expect(result.projects[1]).toMatchObject({ pct: 60, pctBefore: 40, remaining: 2, titles: ["T-a"] });
  });

  it("sem entrega mas com movimento vai só pelo nome; parado não aparece", () => {
    expect(result.inProgress).toEqual(["Só começou"]);
  });
});

describe("textos da semana", () => {
  it("só valem para a semana em que foram escritos", () => {
    const saved = { week: "weekly:2026-W45", phrases: { p1: "Frase" }, highlights: "Texto", ai_at: null };
    expect(weeklyContentFor(saved, "weekly:2026-W45")).toEqual(saved);
    expect(weeklyContentFor(saved, "weekly:2026-W46")).toEqual({ week: "weekly:2026-W46", phrases: {}, highlights: "", ai_at: null });
    expect(weeklyContentFor(null, "weekly:2026-W46").phrases).toEqual({});
  });

  it("IA: pergunta pelo número do projeto e ignora o que não casa", () => {
    const projects = [
      { id: "p1", name: "Portal", pct: 1, pctBefore: 0, deliveries: 1, remaining: 1, titles: ["Tela de login"] },
    ];
    expect(phrasesQuestion(projects)).toBe("Projeto 1: Portal\nAtividades concluídas na semana:\n- Tela de login");
    const raw = '```json\n{"frases":[{"projeto":1,"frase":" Entrar ficou\\n mais fácil. "},{"projeto":9,"frase":"x"}]}\n```';
    expect(readPhrases(raw, projects)).toEqual({ p1: "Entrar ficou mais fácil." });
    expect(readPhrases("sem json", projects)).toEqual({});
  });
});

describe("texto, legenda e arquivo", () => {
  const labels = { periodStart: week.labelStart, periodEnd: week.labelEnd };
  const projects = [
    { name: "Hora Point", pct: 62, pctBefore: 50, deliveries: 3, remaining: 10, forecastWeeks: 3, phrase: "Ficou mais rápido." },
    { name: "Demandas", isLog: true, pct: 100, pctBefore: 0, deliveries: 1, remaining: 0 },
  ];

  it("versão em texto", () => {
    expect(formatWeeklyText({ ...labels, projects, inProgress: ["ELO"] })).toBe(
      [
        "*Time Inovação · Semana 02/11 a 06/11*",
        "",
        "*Hora Point*",
        "▓▓▓▓▓▓░░░░ 62% · 3 entregas na semana",
        "Ficou mais rápido.",
        "Faltam 10 atividades, cerca de 3 semanas no ritmo atual",
        "",
        "*Demandas*",
        "1 entrega na semana",
        "",
        "Também em andamento: ELO",
      ].join("\n")
    );
  });

  it("legenda curta", () => {
    expect(formatWeeklyCaption({ ...labels, weekNumber: weekNumberFromKey(week.key), projects })).toBe(
      [
        "*Time Inovação · Acompanhamento semanal*",
        "Semana 45 · 02/11 a 06/11",
        "",
        "4 entregas em 2 projetos nesta semana.",
        "O avanço de cada projeto está no PDF.",
      ].join("\n")
    );
  });

  it("nome do arquivo com a semana do envio, sem barras", () => {
    expect(weeklyPdfFileName(week.labelStart, week.labelEnd, 45)).toBe("Time Inovação - Semana 45 - 02-11 a 06-11.pdf");
    expect(weekNumberFromKey("daily:2026-11-06")).toBeNull();
  });
});
