import { describe, expect, it } from "vitest";
import {
  formatWeeklyText,
  pickActiveSprint,
  progressBar,
  projectProgress,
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
        "*Inovação · Semana 31/10 a 06/11*",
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
