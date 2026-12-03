import { describe, expect, it } from "vitest";
import { citedKeys, findSimilar, similarLabel, subjectWords, titleScore, type SimilarDraft, type SimilarTask } from "@/lib/similar";

const task = (id: string, title: string, p: Partial<SimilarTask> = {}): SimilarTask => ({
  id, title, project_id: "p1", task_number: Number(id.replace(/\D/g, "")) || null, key: null, where: "backlog", ...p,
});
const draft = (id: string, title: string, p: Partial<SimilarDraft> = {}): SimilarDraft => ({
  id, title, description: null, project_id: "p1", kind: "new", task_id: null, decision: "include", similar_ignored: [], ...p,
});

describe("tarefas parecidas", () => {
  it("tira acento, plural e as palavras genéricas", () => {
    expect([...subjectWords("Ajustar as telas de Login do Google")]).toEqual(["login", "google"]);
    expect([...subjectWords("Criar a tarefa nova")]).toEqual([]);
  });

  it("é rígida: assunto diferente não aponta", () => {
    expect(titleScore("Ajustar tela de login", "Ajustar tela de cadastro")).toBe(0);
    expect(titleScore("Corrigir relatório semanal", "Criar relatório mensal")).toBe(0);
    expect(titleScore("Integrar login do Google", "Integrar login com Microsoft")).toBe(0);
  });

  it("aponta o mesmo assunto com palavras diferentes", () => {
    expect(titleScore("Corrigir o login do Google", "Ajustar login Google")).toBe(1);
    expect(titleScore("Ajustar exportação do relatório semanal em PDF", "Exportar relatório semanal PDF")).toBeGreaterThan(0.6);
  });

  it("lê o código citado", () => {
    expect([...citedKeys("Terminar a SF-12 e a sf 7")]).toEqual(["SF-12", "SF-7"]);
  });

  it("acha a tarefa do backlog do mesmo projeto, a mais parecida", () => {
    const tasks = [
      task("t1", "Login com Google", { key: "SF-1" }),
      task("t2", "Corrigir login Google no celular", { key: "SF-2" }),
      task("t3", "Login com Google", { project_id: "p2", key: "HP-3" }),
    ];
    const m = findSimilar([draft("d1", "Ajustar login com Google")], tasks).get("d1");
    expect(m).toMatchObject({ type: "task", task: { id: "t1" }, byCode: false, inPlanning: false });
  });

  it("o código citado vale de qualquer projeto", () => {
    const tasks = [task("t9", "Outra coisa", { project_id: "p2", key: "HP-9", where: "sprint", sprintTitle: "Semana 49" })];
    const m = findSimilar([draft("d1", "Terminar a HP-9")], tasks).get("d1");
    expect(m).toMatchObject({ type: "task", byCode: true });
    expect(similarLabel(m!, () => "")).toBe('Parece a HP-9 "Outra coisa", que já está na sprint "Semana 49"');
  });

  it("aponta a mesma atividade falada em dois projetos, e para depois do É outra", () => {
    const drafts = [draft("d1", "Configurar backup do banco"), draft("d2", "Backup do banco diário", { project_id: "p2" })];
    expect(findSimilar(drafts, []).get("d1")).toMatchObject({ type: "draft", draft: { id: "d2" } });
    expect(findSimilar(drafts, []).get("d2")).toMatchObject({ type: "draft", draft: { id: "d1" } });
    const ignored = [{ ...drafts[0], similar_ignored: ["d2"] }, drafts[1]];
    expect(findSimilar(ignored, []).size).toBe(0);
  });

  it("não olha tarefas já puxadas nem as que voltam ao backlog; diz quando a tarefa já está no planning", () => {
    const tasks = [task("t1", "Backup do banco")];
    const drafts = [
      draft("d1", "Configurar backup do banco"),
      draft("d0", "Backup do banco", { kind: "existing", task_id: "t1" }),
      draft("d3", "Backup do banco", { decision: "backlog" }),
    ];
    const r = findSimilar(drafts, tasks);
    expect([...r.keys()]).toEqual(["d1"]);
    expect(r.get("d1")).toMatchObject({ type: "task", inPlanning: true });
  });

  it("É outra numa tarefa: para de apontar", () => {
    const r = findSimilar([draft("d1", "Login com Google", { similar_ignored: ["t1"] })], [task("t1", "Login com Google")]);
    expect(r.size).toBe(0);
  });
});
