import { describe, expect, it } from "vitest";
import { fillWeeklyContent, isWeeklyDraftTime, weeklyContentFor, type WeeklyProject } from "../../supabase/functions/team-reports/format";
import { HIGHLIGHTS_MAX, HIGHLIGHTS_TITLE, highlightsQuestion, readHighlights } from "../../supabase/functions/team-reports/highlights";
import { parseHighlights } from "../../supabase/functions/team-reports/weekly-pdf";

const project = (name: string, done: [string, number][]): WeeklyProject => ({
  id: name, name, pct: 0, pctBefore: 0, deliveries: done.length, remaining: 0,
  done: done.map(([title, minutes]) => ({ title, minutes })),
});
const answer = (demandas: unknown[]) => JSON.stringify({ demandas });

describe("demandas principais do semanal", () => {
  it("numera as atividades de todos os projetos, as mais longas primeiro", () => {
    const q = highlightsQuestion([project("HoraPoint", [["Ajuste", 10], ["Banco\nde horas", 120]]), project("Vazio", []), project("Portal", [["Login", 0]])]);
    expect(q).toEqual({ count: 3, text: "Projeto: HoraPoint\n1. Banco de horas (120 min)\n2. Ajuste (10 min)\n\nProjeto: Portal\n3. Login" });
  });

  it("descarta demanda sem atividade real, repetida ou vazia, e respeita o máximo", () => {
    const ok = (t: string) => ({ titulo: t, descricao: "Feito.", atividades: [1] });
    const raw = "```json" + answer([
      { titulo: "Inventada", descricao: "x", atividades: [99] },
      { titulo: "Sem lista", descricao: "x" },
      { titulo: "", descricao: "x", atividades: [1] },
      ok("Uma"), ok("uma"), ...Array.from({ length: 9 }, (_, i) => ok(`D${i}`)),
    ]) + "```";
    const text = readHighlights(raw, 3);
    expect(text.split("\n")).toHaveLength(HIGHLIGHTS_MAX + 1);
    expect(text).not.toMatch(/Inventada|Sem lista/);
    expect(readHighlights("sem json", 3)).toBe("");
    expect(readHighlights(answer([]), 3)).toBe("");
  });

  it("o PDF entende o texto, mesmo com dois-pontos e título comprido", () => {
    const { title, items } = parseHighlights(
      readHighlights(answer([{ titulo: "Banco: " + "horas ".repeat(20), descricao: "No HoraPoint: saldo do mês.", atividades: [2] }]), 2)
    );
    expect(title).toBe(HIGHLIGHTS_TITLE.toLocaleUpperCase("pt-BR"));
    expect(items).toHaveLength(1);
    expect(items[0].title).toMatch(/^Banco horas.*\.\.\.$/);
    expect(items[0].text).toBe("No HoraPoint: saldo do mês.");
  });

  it("a IA só preenche o que está em branco", () => {
    const saved = weeklyContentFor({ week: "w", phrases: { a: "Minha", b: " " }, highlights: "" }, "w");
    const next = fillWeeklyContent(saved, { phrases: { a: "IA", b: "IA b" }, highlights: "IA h" }, new Date(0));
    expect(next).toEqual({ week: "w", phrases: { a: "Minha", b: "IA b" }, highlights: "IA h", ai_at: "1970-01-01T00:00:00.000Z" });
    expect(fillWeeklyContent({ ...saved, highlights: "Meu" }, { phrases: {}, highlights: "IA" }, new Date(0)).highlights).toBe("Meu");
    // Semana nova: começa do zero, inclusive a marca da IA.
    expect(weeklyContentFor(next, "outra")).toEqual({ week: "outra", phrases: {}, highlights: "", ai_at: null });
  });

  it("prepara duas horas antes, só no dia do envio e com o relatório ligado", () => {
    const s = { enabled: true, send_hour: 18, weekdays: [5] };
    const at = (iso: string) => new Date(iso);
    expect(isWeeklyDraftTime(s, at("2026-12-18T19:02:00Z"))).toBe(true); // sexta 16h
    expect(isWeeklyDraftTime(s, at("2026-12-18T20:02:00Z"))).toBe(false);
    expect(isWeeklyDraftTime(s, at("2026-12-17T19:02:00Z"))).toBe(false);
    expect(isWeeklyDraftTime({ ...s, enabled: false }, at("2026-12-18T19:02:00Z"))).toBe(false);
    expect(isWeeklyDraftTime({ ...s, send_hour: 0 }, at("2026-12-18T03:02:00Z"))).toBe(false);
  });
});
