import { describe, expect, it } from "vitest";
import {
  blockedDays,
  blockedForLabel,
  defaultDemandTitle,
  impedimentCategoryLabel,
  IMPEDIMENT_CATEGORIES,
} from "@/lib/impediments";
import {
  IMPEDIMENT_LABELS,
  dailyPeriod,
  formatDailyText,
  type DailyTask,
} from "../../supabase/functions/team-reports/format";

const now = new Date("2026-12-02T15:00:00.000Z");

describe("impedimentos", () => {
  it("conta os dias impedida e escreve o rótulo do cartão", () => {
    expect(blockedDays("2026-12-02T10:00:00.000Z", now)).toBe(0);
    expect(blockedForLabel("2026-12-02T10:00:00.000Z", now)).toBe("Impedida hoje");
    expect(blockedForLabel("2026-12-01T14:00:00.000Z", now)).toBe("Impedida há 1 dia");
    expect(blockedForLabel("2026-11-28T15:00:00.000Z", now)).toBe("Impedida há 4 dias");
  });

  it("traduz o motivo e cai em 'Outro motivo' para valores desconhecidos", () => {
    expect(impedimentCategoryLabel("person")).toBe("Dependo de outra pessoa");
    expect(impedimentCategoryLabel("xyz")).toBe("Outro motivo");
  });

  it("sugere o título da demanda e respeita o limite de 160 caracteres", () => {
    expect(defaultDemandTitle("Integrar pagamento")).toBe("Destravar: Integrar pagamento");
    expect(defaultDemandTitle("x".repeat(200))).toHaveLength(160);
  });

  it("os motivos do relatório do WhatsApp são os mesmos do app", () => {
    for (const c of IMPEDIMENT_CATEGORIES) expect(IMPEDIMENT_LABELS[c.value]).toBe(c.label);
    expect(Object.keys(IMPEDIMENT_LABELS)).toHaveLength(IMPEDIMENT_CATEGORIES.length);
  });
});

describe("resumo diário com impedidas", () => {
  const period = dailyPeriod(now, [1, 2, 3, 4, 5]);
  const base = { now, periodStart: period.start, periodEnd: period.end };
  const task = (t: Partial<DailyTask>): DailyTask => ({ title: "Tarefa", project: "Portal", person: "Dev Um", ...t });

  it("mostra a contagem no topo e, por pessoa, as impedidas primeiro com motivo e dias", () => {
    const { text, people } = formatDailyText({
      ...base,
      done: [],
      open: [task({ title: "Tela de login" })],
      overdue: [],
      blocked: [
        task({ title: "Integração de pagamento", blocked_days: 3, blocked_reason: "Dependo de outra pessoa" }),
        task({ title: "Deploy", person: "Dev Dois", blocked_days: 0, blocked_reason: null }),
      ],
    });

    expect(text).toContain("0 concluídas · 1 em andamento · 0 atrasadas\nHoras das tarefas concluídas: 0 min\n2 impedidas");
    expect(text).toContain(
      "*Dev Um* · 0 concluídas\nImpedida:\n• Portal — Integração de pagamento (há 3 dias: Dependo de outra pessoa)\nEm andamento:\n_Portal_\n• Tela de login"
    );
    expect(text).toContain("*Dev Dois* · 0 concluídas\nImpedida:\n• Portal — Deploy (desde hoje)");
    // Os números enviados ao n8n não ganham campos novos nem contam as impedidas como abertas.
    expect(people.find((p) => p.name === "Dev Um")).toEqual({ name: "Dev Um", done: 0, hours: 0, open: 1, overdue: 0 });
  });

  it("sem impedidas, o texto fica igual ao de antes", () => {
    const input = { ...base, done: [], open: [task({})], overdue: [] };
    expect(formatDailyText(input).text).toBe(formatDailyText({ ...input, blocked: [] }).text);
    expect(formatDailyText(input).text).not.toContain("mpedida");
  });
});
