import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { branchName, staleDays, taskKey } from "@/lib/task-key";
import { nextSprintDates, nextSprintTitle } from "@/lib/sprint-close";
import { formatCycleTime, medianCycleTimeHours, type DoneMetricsItem } from "@/lib/team-metrics";
import { formatDailyText } from "../../supabase/functions/team-reports/format";

describe("chave da tarefa", () => {
  it("junta prefixo e número, e some sem um dos dois", () => {
    expect(taskKey("PC", 12)).toBe("PC-12");
    expect(taskKey(null, 12)).toBeNull();
    expect(taskKey("PC", null)).toBeNull();
  });

  it("monta o nome da branch sem acento e com no máximo 60 caracteres", () => {
    expect(branchName("PC-12", "Ajustar login do Google (OAuth)")).toBe("pc-12-ajustar-login-do-google-oauth");
    expect(branchName("HT-3", "Relatório de exceção — já!")).toBe("ht-3-relatorio-de-excecao-ja");
    const long = branchName("PC-1", "uma tarefa com um titulo bem comprido que passa do limite de sessenta");
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith("-")).toBe(false);
  });
});

describe("tarefa parada", () => {
  const now = new Date("2026-11-26T12:00:00Z");
  it("conta a partir de 3 dias sem trocar de status, só em Fazendo/Testando", () => {
    expect(staleDays("in_progress", "2026-11-22T12:00:00Z", now)).toBe(4);
    expect(staleDays("testing", "2026-11-24T12:00:00Z", now)).toBeNull();
    expect(staleDays("backlog", "2026-10-01T12:00:00Z", now)).toBeNull();
    expect(staleDays("in_progress", null, now)).toBeNull();
  });

  it("aparece no resumo diário, primeiro na lista da pessoa", () => {
    const { text } = formatDailyText({
      now,
      periodStart: new Date("2026-11-25T03:00:00Z"),
      periodEnd: now,
      done: [],
      open: [
        { title: "Nova", project: "Portal", person: "Ana", status: "in_progress", stale_days: null },
        { title: "Esquecida", project: "Portal", person: "Ana", status: "in_progress", stale_days: 6 },
      ],
      overdue: [],
    });
    expect(text).toContain("⏸️ 1 parada há 3+ dias sem mudar de status");
    const lines = text.split("\n");
    const i = lines.findIndex((l) => l.includes("Esquecida"));
    expect(lines[i]).toBe("⏸️ Portal — Esquecida (parada há 6 dias)");
    expect(i).toBeLessThan(lines.findIndex((l) => l.includes("Nova")));
  });
});

describe("encerrar sprint", () => {
  it("sugere o próximo nome", () => {
    expect(nextSprintTitle("Sprint 7")).toBe("Sprint 8");
    expect(nextSprintTitle("Sprint 9 - Portal")).toBe("Sprint 10 - Portal");
    expect(nextSprintTitle("Discovery")).toBe("Discovery 2");
    expect(nextSprintTitle("S12")).toBe("S13");
  });

  it("a próxima começa no dia seguinte e tem a mesma duração", () => {
    expect(nextSprintDates("2026-11-10", "2026-11-23")).toEqual({ start_date: "2026-11-24", end_date: "2026-12-07" });
  });
});

describe("tempo de ciclo", () => {
  const item = (started: string | null, done: string) =>
    ({ started_at: started, done_at: done, created_at: "2026-11-01T00:00:00Z" }) as DoneMetricsItem;

  it("usa a mediana do início à conclusão e ignora quem não tem início ou foi registrada já concluída", () => {
    expect(
      medianCycleTimeHours([
        item("2026-11-01T00:00:00Z", "2026-11-02T00:00:00Z"), // 24 h
        item("2026-11-01T00:00:00Z", "2026-11-04T00:00:00Z"), // 72 h
        item("2026-11-01T00:00:00Z", "2026-11-21T00:00:00Z"), // 480 h (não distorce)
        item("2026-11-05T00:00:00Z", "2026-11-05T00:00:00Z"), // registrada já concluída
        item(null, "2026-11-05T00:00:00Z"),
      ])
    ).toBe(72);
    expect(medianCycleTimeHours([item("2026-11-05T00:00:00Z", "2026-11-05T00:00:00Z")])).toBeNull();
  });

  it("mostra horas abaixo de um dia e dias acima", () => {
    expect(formatCycleTime(0.2)).toBe("1 h");
    expect(formatCycleTime(5.4)).toBe("5 h");
    expect(formatCycleTime(36)).toBe("1,5 dia");
    expect(formatCycleTime(72)).toBe("3 dias");
  });
});
