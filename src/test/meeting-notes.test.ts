import { describe, expect, it } from "vitest";
import { noteView, parseDecisions, type MeetingNote } from "@/lib/meeting-notes";
import { blockReading, joinNotes, mergePrompt, readReading } from "../../supabase/functions/planning-ai/logic";

const note = (p: Partial<MeetingNote>): MeetingNote => ({
  id: "n", planning_id: "pl", project_id: "p1", ai_summary: null, ai_decisions: [], ai_job_id: null, ai_updated_at: null,
  summary: null, decisions: null, edited_at: null, edited_by: null, created_at: "", updated_at: "", ...p,
});

describe("resumo e decisões da reunião", () => {
  it("mostra a da IA até alguém editar; a editada fica mesmo com leitura nova", () => {
    expect(noteView(null)).toMatchObject({ empty: true, edited: false });
    expect(noteView(note({ ai_summary: "Resumo da IA", ai_decisions: ["A"] }))).toMatchObject({
      summary: "Resumo da IA", decisions: ["A"], edited: false, newAi: false,
    });
    const edited = note({ ai_summary: "Resumo da IA", ai_updated_at: "2026-12-03T10:00:00Z", summary: "Meu resumo", decisions: [], edited_at: "2026-12-03T11:00:00Z" });
    expect(noteView(edited)).toMatchObject({ summary: "Meu resumo", edited: true, newAi: false });
    // A IA leu de novo depois da edição.
    expect(noteView({ ...edited, ai_summary: "Resumo novo", ai_updated_at: "2026-12-03T12:00:00Z" }).newAi).toBe(true);
    // Leu de novo e escreveu igual ao editado: nada a avisar.
    expect(noteView({ ...edited, ai_summary: "Meu resumo", ai_decisions: [], ai_updated_at: "2026-12-03T12:00:00Z" }).newAi).toBe(false);
  });

  it("decisões digitadas: uma por linha, sem marcador", () => {
    expect(parseDecisions("- Entregar sexta\n\n2) Pedro revisa\n• Sem deploy na segunda  ")).toEqual(["Entregar sexta", "Pedro revisa", "Sem deploy na segunda"]);
  });

  it("lê a resposta da IA com resumo e decisões (sem repetidas)", () => {
    const r = readReading({ atividades: [{ titulo: "Ajustar login" }], resumo: "  Falamos do login. ", decisoes: ["- Entregar sexta", "entregar sexta", "", 3] });
    expect(r.atividades.map((a) => a.titulo)).toEqual(["Ajustar login"]);
    expect(r.resumo).toBe("Falamos do login.");
    expect(r.decisoes).toEqual(["Entregar sexta"]);
    expect(readReading({ atividades: [] })).toMatchObject({ resumo: "", decisoes: [] });
  });

  it("aceita blocos lidos antes (só a lista) e junta as partes sem IA", () => {
    expect(blockReading([{ titulo: "X" }])).toMatchObject({ atividades: [{ titulo: "X" }], resumo: "" });
    expect(blockReading({ atividades: [], resumo: "R", decisoes: ["D"] })).toMatchObject({ resumo: "R", decisoes: ["D"] });
    expect(blockReading(null).atividades).toEqual([]);
    expect(joinNotes([{ resumo: "Parte 1.", decisoes: ["Entregar sexta"] }, { resumo: "", decisoes: ["entregar sexta", "Pedro revisa"] }])).toEqual({ resumo: "Parte 1.", decisoes: ["Entregar sexta", "Pedro revisa"] });
  });

  it("a junção pede o resumo das partes só quando há", () => {
    const ctx = { weekLabel: "07/12 a 11/12", notes: null, projects: [], people: [], existingTitles: [] };
    expect(mergePrompt(ctx, [], [{ resumo: "Parte A", decisoes: [] }, { resumo: "", decisoes: [] }])).toContain('"resumo":"Parte A"');
    expect(mergePrompt(ctx, [])).not.toContain("Junte também os resumos");
  });
});
