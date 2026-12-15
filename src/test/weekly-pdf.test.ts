import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { parseHighlights, renderWeeklyPdf, splitProjects } from "../../supabase/functions/team-reports/weekly-pdf";
import { weeklyWindow, type WeeklyProject } from "../../supabase/functions/team-reports/format";

// Sexta, 06/11/2026, 18:02 em Brasília → semana de 02/11 a 06/11 (semana 45).
const now = new Date("2026-11-06T21:02:00.000Z");
const week = weeklyWindow(now, [5], 18);
const base = { periodStart: week.labelStart, periodEnd: week.labelEnd, generatedAt: now, weekNumber: 45, previousDeliveries: 12 };

const project = (p: Partial<WeeklyProject>): WeeklyProject => ({
  name: "Projeto",
  pct: 50,
  pctBefore: 40,
  deliveries: 2,
  remaining: 4,
  ...p,
});
const sample = [
  project({ name: "Régua V2", pct: 94, pctBefore: 83, deliveries: 24, remaining: 13, forecastWeeks: 2, phrase: "A cobrança automática ficou mais clara para o cliente e mais fácil de acompanhar pela equipe." }),
  project({ name: "Demandas internas", isLog: true, deliveries: 10 }),
  project({ name: "Crm - Hubvision", pct: 100, pctBefore: 93, deliveries: 4, remaining: 0 }),
];

describe("splitProjects", () => {
  it("sem nada pendente fica à parte; diário de atividades nunca conta como tudo entregue", () => {
    const { open, done } = splitProjects([...sample, project({ name: "Diário", isLog: true, remaining: 0 })]);
    expect(open.map((p) => p.name)).toEqual(["Régua V2", "Demandas internas", "Diário"]);
    expect(done.map((p) => p.name)).toEqual(["Crm - Hubvision"]);
  });
});

describe("renderWeeklyPdf", () => {
  it("gera um PDF A4 de uma página, assinado pelo Time Inovação", async () => {
    const pdf = await renderWeeklyPdf({ ...base, projects: sample });
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe("Time Inovação · Acompanhamento semanal · 02/11 a 06/11");
    expect(doc.getAuthor()).toBe("Time Inovação · Hubvision");
    // Para conferir o visual: SAMPLE_PDF=caminho.pdf npx vitest run weekly-pdf
    if (process.env.SAMPLE_PDF) writeFileSync(process.env.SAMPLE_PDF, pdf);
  });

  it("quem andou sem entregar entra só pelo nome, numa nota", async () => {
    const pdf = await renderWeeklyPdf({ ...base, projects: sample.slice(0, 2), inProgress: ["Site", "Hvideias"] });
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(1);
  });

  it("sem projetos ainda gera o PDF (pré-visualização)", async () => {
    const pdf = await renderWeeklyPdf({ ...base, projects: [] });
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(1);
  });

  it("texto complementar vira a seção de principais entregas", async () => {
    const text = [
      "Principais Entregas e Evoluções do Time de Inovação",
      "",
      "Zera+ (SaaS):Lançamento como produto independente com infraestrutura própria.",
      "ELLO (Hub de Integrações): Novo sistema que conecta o agente de WhatsApp ao ERP Protheus e ao CRM.",
    ].join("\n");
    const hl = parseHighlights(text);
    expect(hl.title).toBe("PRINCIPAIS ENTREGAS E EVOLUÇÕES DO TIME DE INOVAÇÃO");
    expect(hl.items[0]).toEqual({
      title: "Zera+ (SaaS)",
      text: "Lançamento como produto independente com infraestrutura própria.",
    });
    expect(hl.items).toHaveLength(2);
    expect(parseHighlights("  ").items).toHaveLength(0);

    const pdf = await renderWeeklyPdf({ ...base, projects: sample, highlights: process.env.HIGHLIGHTS ?? text });
    if (process.env.SAMPLE_PDF) writeFileSync(process.env.SAMPLE_PDF.replace(/\.pdf$/, "-entregas.pdf"), pdf);
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it("muitos projetos continuam em outras páginas", async () => {
    const projects = Array.from({ length: 30 }, (_, i) => project({ name: `Projeto ${i + 1}`, pct: i * 3 + 1, pctBefore: i * 3 }));
    const pdf = await renderWeeklyPdf({ ...base, projects });
    if (process.env.SAMPLE_PDF) writeFileSync(process.env.SAMPLE_PDF.replace(/\.pdf$/, "-longo.pdf"), pdf);
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThan(1);
  });
});
