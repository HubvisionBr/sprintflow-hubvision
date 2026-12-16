import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { pdfSafe, renderPlanningPdf } from "@/lib/planning-pdf";
import { pdfNotes, planningPdfInput } from "@/lib/planning-pdf-data";
import type { MeetingNote } from "@/lib/meeting-notes";
import type { Planning, PlanningDraft } from "@/lib/planning";

const planning = {
  id: "pl", week_start: "2026-12-07", week_end: "2026-12-11", days_off: [], days_off_dates: ["2026-12-09"], status: "preparing",
  notes: "Entregar a triagem do HoraPoint e destravar o ProjectHV", sprint_id: null, previous_planning_id: null,
  created_by: null, created_at: "", finalized_at: null, finalized_by: null, closed_at: null,
} as Planning;
const d = (id: string, p: Partial<PlanningDraft>): PlanningDraft => ({
  id, planning_id: "pl", kind: "new", task_id: null, title: "Atividade", description: null, project_id: "p1",
  assignee_id: "ana", estimated_minutes: 120, priority: "medium", task_type: null, decision: "include",
  created_at: id, updated_at: "", source: "manual", review_status: null, ai_evidence: null, ai_timestamp: null, ai_note: null, ai_job_id: null, similar_ignored: [], manager_ask: null, ...p,
});
const drafts = [
  d("1", { title: "Ajustar tela de login do HoraPoint “com aspas” — e travessão 🚀", estimated_minutes: 480 }),
  d("2", { title: "Criar fluxo n8n de triagem", assignee_id: "est", project_id: "p2", estimated_minutes: 900 }),
  d("3", { title: "Revisar relatório semanal", assignee_id: null, estimated_minutes: null }),
  d("4", { title: "Corrigir bug do PDF", kind: "existing", task_id: "t4", assignee_id: "joao", estimated_minutes: 2400 }),
  d("5", { title: "Migrar banco", kind: "carryover", task_id: "t5", assignee_id: "ana", project_id: "p3", estimated_minutes: 600 }),
  d("6", { title: "Documentar API", kind: "carryover", task_id: "t6", assignee_id: "est", project_id: "p2", decision: "backlog" }),
];
const profiles = [
  { id: "ana", email: "ana@x.com", display_name: "Ana Souza", work_minutes_per_day: 480, work_days: [1, 2, 3, 4, 5] },
  { id: "est", email: "est@x.com", display_name: "Pedro (estágio)", work_minutes_per_day: 360, work_days: [1, 2, 3, 4, 5] },
  { id: "joao", email: "joao@x.com", display_name: "João Lima" },
];
const projectName = new Map([["p1", "HoraPoint - Triagem"], ["p2", "Automações n8n"], ["p3", "ProjectHV"]]);

describe("PDF da ata do planning", () => {
  const input = planningPdfInput({ planning, drafts, profiles, projectName, adjustments: new Map(), transcript: null, now: new Date(2026, 11, 4, 17, 30) });

  it("monta os números e agrupa por pessoa", () => {
    expect(input.weekLabel).toBe("07/12 a 11/12");
    expect(input.daysOff).toEqual(["qua 09/12"]);
    expect(input.totals).toEqual({ tasks: 5, people: 3, projects: 3, minutes: 4380 });
    expect(input.people.map((p) => [p.name, p.minutes, p.available, p.tasks.length])).toEqual([
      ["Ana Souza", 1080, 1920, 2],
      ["João Lima", 2400, 1920, 1],
      ["Pedro (estágio)", 900, 1440, 1],
    ]);
    expect(input.unassigned.map((t) => t.title)).toEqual(["Revisar relatório semanal"]);
    expect(input.toBacklog).toEqual([{ title: "Documentar API", project: "Automações n8n", minutes: 120, tag: "Pedro (estágio)" }]);
    expect(input.people[0].tasks[1].tag).toBe("semana anterior");
  });

  it("troca o que a fonte não desenha", () => {
    expect(pdfSafe("“oi” — ok… 🚀 ação")).toBe('"oi" - ok...  ação');
  });

  it("gera o PDF (uma página) e, com transcrição longa, quebra em várias", async () => {
    const short = await renderPlanningPdf(input);
    if (process.env.PDF_OUT) writeFileSync(process.env.PDF_OUT.replace(".pdf", "-curto.pdf"), short);
    const one = await PDFDocument.load(short);
    expect(one.getPageCount()).toBeLessThanOrEqual(2);
    const long = "[00:00:05] Jean: " + "Combinamos as entregas da semana e quem fica com cada uma. ".repeat(300);
    const bytes = await renderPlanningPdf({ ...input, transcript: long });
    const many = await PDFDocument.load(bytes);
    expect(many.getPageCount()).toBeGreaterThan(3);
    if (process.env.PDF_OUT) writeFileSync(process.env.PDF_OUT, bytes);
  }, 30_000);

  it("resumo e decisões: ordem da pauta, versão editada vale, vazio fica de fora", async () => {
    const note = (project_id: string | null, p: Partial<MeetingNote>): MeetingNote => ({
      id: project_id ?? "g", planning_id: "pl", project_id, ai_summary: null, ai_decisions: [], ai_job_id: null, ai_updated_at: null,
      summary: null, decisions: null, edited_at: null, edited_by: null, created_at: "", updated_at: "", ...p,
    });
    const notes = [
      note(null, { ai_summary: "Avisos gerais." }),
      note("p3", { ai_summary: "Migração atrasou.", ai_decisions: ["Migrar na quinta"] }),
      note("p1", { ai_summary: "IA velha", summary: "Triagem quase pronta.", decisions: ["Entregar sexta", "Pedro revisa"] }),
      note("p2", {}),
    ];
    const out = pdfNotes(notes, ["p1", "p3"], projectName);
    expect(out).toEqual([
      { name: "HoraPoint - Triagem", summary: "Triagem quase pronta.", decisions: ["Entregar sexta", "Pedro revisa"] },
      { name: "ProjectHV", summary: "Migração atrasou.", decisions: ["Migrar na quinta"] },
      { name: "Assuntos gerais", summary: "Avisos gerais.", decisions: [] },
    ]);
    const bytes = await renderPlanningPdf({ ...input, meetingNotes: out });
    if (process.env.PDF_OUT) writeFileSync(process.env.PDF_OUT.replace(".pdf", "-resumo.pdf"), bytes);
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThanOrEqual(1);
  }, 30_000);
});
