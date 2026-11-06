import { describe, expect, it } from "vitest";
import {
  formatWeeklyCaption,
  formatWeeklyText,
  pickActiveSprint,
  progressBar,
  projectProgress,
  weekNumberFromKey,
  weeklyPdfFileName,
  weeklyPeriod,
  type ProgressItem,
} from "../../supabase/functions/team-reports/format";

// Sexta, 06/11/2026, 17:02 em Brasília → semana de 31/10 a 06/11.
const now = new Date("2026-11-06T20:02:00.000Z");
const week = weeklyPeriod(now);

const item = (t: Partial<ProgressItem>): ProgressItem => ({
  status: "backlog",
  sprint_id: null,
  created_at: "2026-10-01T12:00:00.000Z",
  done_at: null,
  ...t,
});
const doneAt = (iso: string, extra: Partial<ProgressItem> = {}) => item({ status: "done", done_at: iso, ...extra });

describe("progressBar", () => {
  it("10 blocos, cada um vale 10%", () => {
    expect(progressBar(0)).toBe("░░░░░░░░░░");
    expect(progressBar(62)).toBe("▓▓▓▓▓▓░░░░");
    expect(progressBar(97)).toBe("▓▓▓▓▓▓▓▓▓░"); // 97% não parece 100%
    expect(progressBar(100)).toBe("▓▓▓▓▓▓▓▓▓▓");
    expect(progressBar(130)).toBe("▓▓▓▓▓▓▓▓▓▓");
  });
});

describe("projectProgress", () => {
  it("sem sprint: todas as tarefas do projeto, com a variação da semana", () => {
    const items = [
      doneAt("2026-10-20T12:00:00.000Z"), // já estava pronta antes da semana
      doneAt("2026-11-03T12:00:00.000Z"), // concluída nesta semana
      item({ status: "in_progress" }),
      item({ status: "backlog" }),
    ];
    const p = projectProgress(items, null, week.start);
    expect(p).toMatchObject({ total: 4, done: 2, pct: 50, previousPct: 25, delta: 25 });
  });

  it("tarefa criada nesta semana não entra no % do começo da semana", () => {
    const items = [
      doneAt("2026-10-20T12:00:00.000Z"),
      item({ status: "backlog" }),
      item({ status: "backlog", created_at: "2026-11-04T12:00:00.000Z" }),
    ];
    const p = projectProgress(items, null, week.start);
    expect(p.previousPct).toBe(50); // 1 de 2 que existiam
    expect(p.pct).toBe(33); // 1 de 3 agora
    expect(p.delta).toBeLessThan(0);
  });

  it("com sprint ativa: só as tarefas dela", () => {
    const sprint = { id: "s1", start_date: "2026-10-26" };
    const items = [
      doneAt("2026-11-02T12:00:00.000Z", { sprint_id: "s1" }),
      item({ sprint_id: "s1" }),
      doneAt("2026-09-01T12:00:00.000Z"), // fora da sprint
    ];
    expect(projectProgress(items, sprint, week.start)).toMatchObject({ total: 2, done: 1, pct: 50, previousPct: 0 });
  });

  it("100% só com tudo concluído", () => {
    const items = [
      ...Array.from({ length: 249 }, () => doneAt("2026-10-20T12:00:00.000Z")),
      item({ status: "in_progress" }),
    ];
    expect(projectProgress(items, null, week.start).pct).toBe(99);
  });

  it("sprint que começou dentro da semana parte de 0%", () => {
    const sprint = { id: "s2", start_date: "2026-11-04" };
    const items = [doneAt("2026-10-20T12:00:00.000Z", { sprint_id: "s2" }), item({ sprint_id: "s2" })];
    expect(projectProgress(items, sprint, week.start)).toMatchObject({ pct: 50, previousPct: 0, delta: 50 });
  });
});

describe("pickActiveSprint", () => {
  const s = (id: string, start: string, end: string, status = "active") => ({ id, start_date: start, end_date: end, status });

  it("prefere a sprint no ar hoje e ignora as concluídas", () => {
    const sprints = [s("antiga", "2026-10-01", "2026-10-15"), s("atual", "2026-11-04", "2026-11-06"), s("feita", "2026-11-01", "2026-11-30", "completed")];
    expect(pickActiveSprint(sprints, now)?.id).toBe("atual");
  });

  it("sem nenhuma no ar, a que começou por último; sem abertas, nenhuma", () => {
    expect(pickActiveSprint([s("a", "2026-09-01", "2026-09-10"), s("b", "2026-10-01", "2026-10-10")], now)?.id).toBe("b");
    expect(pickActiveSprint([s("c", "2026-11-01", "2026-11-30", "completed")], now)).toBeNull();
  });
});

describe("formatWeeklyText", () => {
  it("só o progresso por projeto, em ordem alfabética, com variação quando andou", () => {
    const text = formatWeeklyText({
      periodStart: week.start,
      periodEnd: week.end,
      projects: [
        { name: "Portal de Chamados", pct: 35, delta: 0 },
        { name: "Hora Point", pct: 62, delta: 8 },
        { name: "Régua V2", pct: 90, delta: -5 },
      ],
    });
    expect(text).toBe(
      [
        "*Time Inovação · Semana 31/10 a 06/11*",
        "",
        "*Hora Point*",
        "▓▓▓▓▓▓░░░░ 62% (+8% na semana)",
        "",
        "*Portal de Chamados*",
        "▓▓▓░░░░░░░ 35%",
        "",
        "*Régua V2*",
        "▓▓▓▓▓▓▓▓▓░ 90%",
      ].join("\n")
    );
  });

  it("sem projetos marcados avisa", () => {
    const text = formatWeeklyText({ periodStart: week.start, periodEnd: week.end, projects: [] });
    expect(text).toContain("Nenhum projeto marcado para o relatório semanal.");
  });
});

describe("legenda e arquivo do PDF", () => {
  it("número da semana vem da chave do período", () => {
    expect(week.key).toBe("weekly:2026-W45");
    expect(weekNumberFromKey(week.key)).toBe(45);
    expect(weekNumberFromKey("daily:2026-11-06")).toBeNull();
  });

  it("legenda curta, assinada pelo Time Inovação", () => {
    const caption = formatWeeklyCaption({
      periodStart: week.start,
      periodEnd: week.end,
      weekNumber: 45,
      projects: [
        { pct: 87, delta: 4 },
        { pct: 79, delta: 1 },
        { pct: 36, delta: 0 },
      ],
    });
    expect(caption).toBe(
      [
        "*Time Inovação · Acompanhamento semanal*",
        "Semana 45 · 31/10 a 06/11",
        "",
        "Progresso médio de 67% em 3 projetos; 2 avançaram na semana.",
        "O detalhe de cada projeto está no PDF.",
      ].join("\n")
    );
  });

  it("nome do arquivo com a semana do envio, sem barras", () => {
    expect(weeklyPdfFileName(week.start, week.end, 45)).toBe("Time Inovação - Semana 45 - 31-10 a 06-11.pdf");
    expect(weeklyPdfFileName(week.start, week.end, null)).toBe("Time Inovação - Semana 31-10 a 06-11.pdf");
  });
});
