import { describe, expect, it } from "vitest";
import {
  blockPrompt,
  dedupeByTitle,
  matchPerson,
  matchProject,
  normalizeActivity,
  parseJsonLoose,
  readActivities,
  splitBlocks,
  SYSTEM_PROMPT,
  toDraft,
  type Activity,
} from "../../supabase/functions/planning-ai/logic";
import { draftIssues } from "@/lib/planning";

const projects = [
  { id: "p1", name: "HoraPoint - Triagem" },
  { id: "p2", name: "ProjectHV" },
  { id: "p3", name: "Portal do Cliente" },
  { id: "p4", name: "Portal Interno" },
];
const people = [
  { id: "u1", name: "Ana Souza", email: "ana.souza@hubvision.com.br" },
  { id: "u2", name: "Pedro Dutra", email: "pedro.dutra@hubvision.com.br" },
  { id: "u3", name: "Pedro Lima", email: "plima@hubvision.com.br" },
  { id: "u4", name: "Jean Ricardo", email: "jean@hubvision.com.br" },
];

describe("corte da transcrição em blocos", () => {
  it("respeita o tamanho e corta só no fim da linha", () => {
    const text = Array.from({ length: 100 }, (_, i) => `[00:${String(i).padStart(2, "0")}:00] fala número ${i}`).join("\n");
    const blocks = splitBlocks(text, 500);
    expect(blocks.length).toBeGreaterThan(3);
    expect(blocks.every((b) => b.length <= 500)).toBe(true);
    expect(blocks.join("\n")).toBe(text);
  });

  it("linha gigante sem quebra é cortada em pedaços", () => {
    expect(splitBlocks("x".repeat(1200), 500)).toHaveLength(3);
  });
});

describe("leitura da resposta da IA", () => {
  it("aceita JSON com ```json e texto em volta", () => {
    expect(parseJsonLoose('```json\n{"atividades": []}\n```')).toEqual({ atividades: [] });
    expect(parseJsonLoose('Aqui está: {"atividades": [1]} pronto')).toEqual({ atividades: [1] });
    expect(() => parseJsonLoose("sem json")).toThrow();
  });

  it("arruma campos e descarta o que não serve", () => {
    const a = normalizeActivity({
      titulo: "  Ajustar a tela de login  ",
      prioridade: "Urgente",
      tempo_minutos: "180",
      tipo: "fe",
      horario: "[01:42:10]",
    });
    expect(a).toMatchObject({ titulo: "Ajustar a tela de login", prioridade: "critica", tempo_minutos: 180, tipo: "FE", horario: "01:42:10", projeto: "" });
    expect(normalizeActivity({ titulo: "ok" })).toBeNull();
    expect(normalizeActivity({ titulo: "Tarefa", tempo_minutos: -5 })?.tempo_minutos).toBe(0);
    expect(readActivities({ atividades: [{ titulo: "Fazer X" }, null, { titulo: "" }] })).toHaveLength(1);
    expect(readActivities({ nada: true })).toEqual([]);
  });
});

describe("casar nomes com a plataforma", () => {
  it("projeto exato, parcial e ambíguo", () => {
    expect(matchProject("horapoint triagem", projects)?.id).toBe("p1");
    expect(matchProject("HoraPoint", projects)?.id).toBe("p1");
    expect(matchProject("project hv", projects)).toBeNull(); // espaço muda: não arrisca
    expect(matchProject("ProjectHV", projects)?.id).toBe("p2");
    expect(matchProject("Portal", projects)).toBeNull(); // dois portais: ambíguo
    expect(matchProject("", projects)).toBeNull();
  });

  it("pessoa por nome, apelido do e-mail e primeiro nome único", () => {
    expect(matchPerson("Ana", people)?.id).toBe("u1");
    expect(matchPerson("ana souza", people)?.id).toBe("u1");
    expect(matchPerson("Jean", people)?.id).toBe("u4");
    expect(matchPerson("plima", people)?.id).toBe("u3");
    expect(matchPerson("Pedro", people)).toBeNull(); // dois Pedros
    expect(matchPerson("Dutra", people)?.id).toBe("u2");
    expect(matchPerson("Pedrinho", people)).toBeNull();
  });

  it("vira rascunho com observação do que não casou", () => {
    const a: Activity = {
      titulo: "Corrigir PDF",
      descricao: "",
      projeto: "ProjectHV",
      responsavel: "Pedrinho",
      tempo_minutos: 0,
      prioridade: "alta",
      tipo: "",
      trecho: "o Pedrinho corrige o PDF",
      horario: "00:12:05",
    };
    expect(toDraft(a, { projects, people })).toEqual({
      title: "Corrigir PDF",
      description: null,
      project_id: "p2",
      assignee_id: null,
      estimated_minutes: null,
      priority: "high",
      task_type: null,
      ai_evidence: "o Pedrinho corrige o PDF",
      ai_timestamp: "00:12:05",
      ai_note: "Responsável citado: Pedrinho",
    });
    expect(toDraft({ ...a, projeto: "Inexistente", responsavel: "" }, { projects, people }).ai_note).toBe("Projeto citado: Inexistente");
  });

  it("junta repetidas pelo título e completa o que faltava", () => {
    const base: Activity = { titulo: "Ajustar login", descricao: "a", projeto: "", responsavel: "", tempo_minutos: 0, prioridade: "media", tipo: "", trecho: "", horario: "" };
    const out = dedupeByTitle([base, { ...base, titulo: "ajustar  LOGIN", responsavel: "Ana", descricao: "b", tempo_minutos: 60 }]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ responsavel: "Ana", tempo_minutos: 60, descricao: "a b" });
  });
});

describe("pedido e revisão", () => {
  it("o pedido leva projetos, pessoas, o que já existe e a parte", () => {
    const p = blockPrompt({ weekLabel: "07/12 a 11/12", notes: "Entregar triagem", projects, people, existingTitles: ["Revisar relatório"] }, "texto", 1, 4);
    expect(p).toContain("HoraPoint - Triagem");
    expect(p).toContain("Ana Souza (ana.souza)");
    expect(p).toContain("Revisar relatório");
    expect(p).toContain("parte 2 de 4");
    expect(p).toContain("Entregar triagem");
  });

  it("sugestão da IA a revisar bloqueia; confirmada não", () => {
    const d = { title: "Ajustar login", project_id: "p1", assignee_id: "u1", decision: "include" };
    expect(draftIssues({ ...d, source: "ai", review_status: "pending" })).toEqual(["A revisar"]);
    expect(draftIssues({ ...d, source: "ai", review_status: "confirmed" })).toEqual([]);
    expect(draftIssues({ ...d, source: "manual", review_status: null })).toEqual([]);
  });
});

describe("prompt de planilha", () => {
  it("explica como ler partes que começam com PLANILHA:", () => {
    expect(SYSTEM_PROMPT).toContain("PLANILHA:");
    expect(SYSTEM_PROMPT).toContain("uma atividade por linha");
    expect(SYSTEM_PROMPT).toContain("[Linha N]");
  });
});
