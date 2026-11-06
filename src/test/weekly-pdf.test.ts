import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { renderWeeklyPdf, splitProjects } from "../../supabase/functions/team-reports/weekly-pdf";
import { weeklyPeriod } from "../../supabase/functions/team-reports/format";

// Sexta, 06/11/2026, 17:02 em Brasília → semana de 31/10 a 06/11 (semana 45).
const now = new Date("2026-11-06T20:02:00.000Z");
const week = weeklyPeriod(now);
const base = { periodStart: week.start, periodEnd: week.end, generatedAt: now, weekNumber: 45 };

const sample = [
  { name: "Demandas internas", pct: 87, delta: 4 },
  { name: "HoraPoint - Triagem", pct: 79, delta: 1 },
  { name: "Hvideias", pct: 97, delta: 0 },
  { name: "Prestação de Contas HV", pct: 36, delta: 0 },
  { name: "Régua V2", pct: 91, delta: 0 },
  { name: "Site HUBVISION", pct: 50, delta: 0 },
  { name: "SprintFlow", pct: 100, delta: 100 },
  { name: "Portal de chamados", pct: 100, delta: 0 },
];

describe("splitProjects", () => {
  it("em andamento do mais avançado ao menos; concluídos à parte, em ordem alfabética", () => {
    const { open, done } = splitProjects(sample);
    expect(open.map((p) => p.pct)).toEqual([97, 91, 87, 79, 50, 36]);
    expect(done.map((p) => p.name)).toEqual(["Portal de chamados", "SprintFlow"]);
  });
});

describe("renderWeeklyPdf", () => {
  it("gera um PDF A4 de uma página, assinado pelo Time Inovação", async () => {
    const pdf = await renderWeeklyPdf({ ...base, projects: sample });
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe("Time Inovação · Acompanhamento semanal · 31/10 a 06/11");
    expect(doc.getAuthor()).toBe("Time Inovação · Hubvision");
    // Para conferir o visual: SAMPLE_PDF=caminho.pdf npx vitest run weekly-pdf
    if (process.env.SAMPLE_PDF) writeFileSync(process.env.SAMPLE_PDF, pdf);
  });

  it("sem projetos ainda gera o PDF (pré-visualização)", async () => {
    const pdf = await renderWeeklyPdf({ ...base, projects: [] });
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(1);
  });

  it("muitos projetos continuam em outras páginas", async () => {
    const projects = Array.from({ length: 30 }, (_, i) => ({ name: `Projeto ${i + 1}`, pct: i * 4, delta: i % 3 }));
    const pdf = await renderWeeklyPdf({ ...base, projects });
    if (process.env.SAMPLE_PDF) writeFileSync(process.env.SAMPLE_PDF.replace(/\.pdf$/, "-longo.pdf"), pdf);
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThan(1);
  });
});
