import { describe, expect, it } from "vitest";
import {
  DAILY_LIMITS,
  dailyPeriod,
  formatDailyText,
  normalizeWhatsapp,
  type DailyTask,
} from "../../supabase/functions/team-reports/format";
import { formatWhatsapp, parseWhatsappNumbers } from "@/lib/team-reports";

// Quarta, 04/11/2026, 08:02 em Brasília.
const now = new Date("2026-11-04T11:02:00.000Z");

const task = (t: Partial<DailyTask>): DailyTask => ({
  title: "Tarefa",
  project: "Hora Point",
  person: "Dev Um",
  ...t,
});

describe("normalizeWhatsapp", () => {
  it("põe o 55 quando vem só DDD + número", () => {
    expect(normalizeWhatsapp("(11) 99999-0000")).toBe("5511999990000");
    expect(normalizeWhatsapp("11 3333-4444")).toBe("551133334444");
  });

  it("mantém DDI informado e JIDs", () => {
    expect(normalizeWhatsapp("+55 11 99999-0000")).toBe("5511999990000");
    expect(normalizeWhatsapp("120363000000000000@g.us")).toBe("120363000000000000@g.us");
  });

  it("recusa o que não parece número", () => {
    expect(normalizeWhatsapp("99999-0000")).toBeNull();
    expect(normalizeWhatsapp("lucas@")).toBeNull();
    expect(normalizeWhatsapp("   ")).toBeNull();
  });
});

describe("parseWhatsappNumbers", () => {
  it("separa por linha, vírgula ou ponto e vírgula, sem duplicar", () => {
    const r = parseWhatsappNumbers("(11) 99999-0000\n+55 11 99999-0000; 21 98888-7777, abc");
    expect(r.valid).toEqual(["5511999990000", "5521988887777"]);
    expect(r.invalid).toEqual(["abc"]);
  });

  it("formata de volta para a tela", () => {
    expect(formatWhatsapp("5511999990000")).toBe("+55 (11) 99999-0000");
    expect(formatWhatsapp("120363000000000000@g.us")).toBe("120363000000000000@g.us");
  });
});

describe("dailyPeriod", () => {
  it("na segunda, com envio de seg a sex, cobre desde sexta", () => {
    const monday = new Date("2026-11-02T11:00:00.000Z");
    const { start, key } = dailyPeriod(monday, [1, 2, 3, 4, 5]);
    expect(start.toISOString()).toBe("2026-10-30T03:00:00.000Z");
    expect(key).toBe("daily:2026-11-02");
  });
});

describe("formatDailyText", () => {
  const period = dailyPeriod(now, [1, 2, 3, 4, 5]);
  const base = { now, periodStart: period.start, periodEnd: period.end };

  it("visão geral no topo e, por pessoa, só a contagem e o que está aberto", () => {
    const { text, totalHours, people } = formatDailyText({
      ...base,
      done: [
        task({ title: "Tela de falta", hours: 2.5 }),
        task({ title: "Filtro por setor", project: "Portal", person: "Dev Dois", hours: 3 }),
        task({ title: "Refatoração", hours: 1.5 }),
      ],
      open: [
        task({ title: "Horas extras", status: "testing" }),
        task({ title: "Listas do Protheus", project: "Protheus", person: "Dev Três" }),
      ],
      overdue: [task({ title: "SSO", person: "Dev Dois", due_date: "2026-11-01T12:00:00.000Z" })],
    });

    expect(totalHours).toBe(7);
    expect(text.split("\n").slice(0, 5)).toEqual([
      "*RESUMO DIÁRIO · 04/11 (quarta-feira)*",
      "",
      "📊 *Visão geral*",
      "3 concluídas · 2 em andamento · 1 atrasada",
      "7h registradas",
    ]);
    expect(text).toContain("*Dev Um* · 2 concluídas · 4h\n🔄 Hora Point — Horas extras");
    expect(text).toContain("*Dev Dois* · 1 concluída · 3h\n⚠️ Hora Point — SSO (venceu 01/11)");
    expect(text).toContain("*Dev Três* · 0 concluídas\n🔄 Protheus — Listas do Protheus");
    // As concluídas entram só na contagem.
    expect(text).not.toContain("Tela de falta");
    expect(text).not.toContain("✅");
    // Quem concluiu mais vem primeiro.
    expect(people.map((p) => p.name)).toEqual(["Dev Um", "Dev Dois", "Dev Três"]);
  });

  it("corta listas longas com +N tarefas", () => {
    const open = Array.from({ length: DAILY_LIMITS.open + 1 }, (_, i) => task({ title: `T${i}` }));
    const { text } = formatDailyText({ ...base, done: [], open, overdue: [] });
    expect(text).toContain("🔄 +1 tarefa");
    expect(text).not.toContain(`T${DAILY_LIMITS.open}`);
    const more = Array.from({ length: DAILY_LIMITS.open + 3 }, (_, i) => task({ title: `T${i}` }));
    expect(formatDailyText({ ...base, done: [], open: more, overdue: [] }).text).toContain("🔄 +3 tarefas");
  });

  it("avisa quando não houve movimentação", () => {
    const { text } = formatDailyText({ ...base, done: [], open: [], overdue: [] });
    expect(text).toContain("Nenhuma movimentação no período.");
  });
});
