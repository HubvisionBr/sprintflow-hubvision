import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_DRAFT,
  askRequest,
  buildRows,
  createRequests,
  loadRequestDraft,
  readRequestFile,
  rowDoubts,
  rowReason,
  saveRequestDraft,
  setRowProject,
  splitRequest,
  suggestPerson,
  type AiRequestItem,
  type RequestContext,
} from "@/lib/manager-request";
import { linkRequest, readRequest, requestPrompt } from "../../supabase/functions/planning-ai/request";

const { invoke, rpc } = vi.hoisted(() => ({ invoke: vi.fn(), rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke }, rpc } }));

const ctx: RequestContext = {
  sprint: { id: "s", number: 1, week_start: "2026-12-11", week_end: "2026-12-24" },
  waiting: [],
  projects: [
    { id: "p1", name: "Portal", team: ["ana", "bia"] },
    { id: "p2", name: "Painel", team: ["bia"] },
    { id: "p3", name: "Vazio", team: [] },
  ],
  people: [
    { id: "ana", name: "Ana", avatar_url: null, open: 5 },
    { id: "bia", name: "Bia", avatar_url: null, open: 1 },
    { id: "caio", name: "Caio", avatar_url: null, open: 0 },
  ],
  done: [
    { title: "Ajustar senha do login", project: "p1", person: "ana" },
    { title: "Corrigir login com senha errada", project: "p1", person: "ana" },
    { title: "Login com senha expirada", project: "p2", person: "caio" },
  ],
};
const ai = (p: Partial<AiRequestItem>): AiRequestItem => ({
  titulo: "Atividade", descricao: "", projeto: "", responsavel: "", prioridade: "media", motivo: "", duvida: "", project_id: null, person_id: null, ...p,
});

describe("quem faz", () => {
  it("usa quem o pedido cita, mesmo de fora da equipe", () => {
    expect(suggestPerson({ title: "x", projectId: "p1", cited: "caio" }, ctx)).toEqual({ personId: "caio", why: "O pedido cita Caio." });
  });
  it("na equipe, prefere quem já fez parecidas, mesmo com mais carga", () => {
    const s = suggestPerson({ title: "Corrigir a senha do login", projectId: "p1", cited: null }, ctx);
    expect(s).toEqual({ personId: "ana", why: "Ana é da equipe, já fez 2 parecidas e está com 5 abertas." });
  });
  it("sem parecidas, quem tem a menor carga, contando o que este pedido já deu", () => {
    expect(suggestPerson({ title: "Relatório de vendas", projectId: "p1", cited: null }, ctx).personId).toBe("bia");
    expect(suggestPerson({ title: "Relatório de vendas", projectId: "p1", cited: null }, ctx, new Map([["bia", 9]])).personId).toBe("ana");
  });
  it("sem projeto ou sem equipe, não escolhe ninguém", () => {
    expect(suggestPerson({ title: "x", projectId: null, cited: null }, ctx)).toEqual({ personId: null, why: "" });
    expect(suggestPerson({ title: "x", projectId: "p3", cited: null }, ctx).personId).toBeNull();
  });
});

describe("revisão", () => {
  it("monta as linhas e aponta as dúvidas", () => {
    const [a, b] = buildRows(
      [
        ai({ titulo: "Corrigir login com senha", project_id: "p1", prioridade: "critica", motivo: "cliente parado" }),
        ai({ titulo: "Ver contrato", projeto: "Jurídico", responsavel: "Zé", duvida: "Qual contrato" }),
      ],
      ctx
    );
    expect([a.priority, a.personId, rowDoubts(a)]).toEqual(["critical", "ana", []]);
    expect(rowReason(a)).toContain("Importância: cliente parado.");
    expect(b.projectId).toBeNull();
    expect(rowDoubts(b).join(" ")).toMatch(/"Jurídico".*Backlog sem projeto.*"Zé".*Qual contrato\./);
    expect(a.id).not.toBe(b.id);
  });
  it("trocar o projeto sugere de novo, menos quando ele escolheu a pessoa", () => {
    const rows = buildRows([ai({ titulo: "Relatório de vendas" })], ctx);
    expect(setRowProject(rows, rows[0].id, "p2", ctx)[0].personId).toBe("bia");
    const fixed = [{ ...rows[0], personId: "caio", personFixed: true }];
    expect(setRowProject(fixed, rows[0].id, "p2", ctx)[0].personId).toBe("caio");
  });
  it("ignora projeto que não existe mais e limita a 100", () => {
    expect(buildRows([ai({ project_id: "sumiu" })], ctx)[0].projectId).toBeNull();
    expect(buildRows(Array.from({ length: 130 }, (_, i) => ai({ titulo: `T${i}` })), ctx)).toHaveLength(100);
  });
});

describe("texto e envio", () => {
  beforeEach(() => {
    invoke.mockReset();
    rpc.mockReset();
    const map = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
      get length() {
        return map.size;
      },
    });
  });
  it("corta no fim da linha sem perder nada", () => {
    const text = Array.from({ length: 50 }, (_, i) => `linha ${i}`).join("\n");
    const parts = splitRequest(text, 100);
    expect(parts.every((p) => p.length <= 100)).toBe(true);
    expect(parts.join("\n")).toBe(text);
    expect(splitRequest("a".repeat(250), 100).join("")).toHaveLength(250);
    expect(splitRequest("  ")).toEqual([]);
  });
  it("lê em partes e tira os títulos repetidos", async () => {
    invoke.mockResolvedValue({ data: { items: [ai({ titulo: "Criar relatório" })] }, error: null });
    const seen: number[] = [];
    const items = await askRequest("palavra ".repeat(2000), (n) => seen.push(n));
    expect(items).toHaveLength(1);
    expect(seen).toEqual([0, 1]);
  });
  it("manda só as marcadas, com o mesmo id", async () => {
    rpc.mockResolvedValue({ data: { tasks: 1, inbox: 0 }, error: null });
    const rows = buildRows([ai({ titulo: "Uma" }), ai({ titulo: "Duas" })], ctx);
    rows[1].keep = false;
    await createRequests(rows, "next");
    expect(rpc).toHaveBeenCalledWith("manager_create_tasks", {
      _when: "next",
      _items: [{ id: rows[0].id, title: "Uma", description: null, project_id: null, assignee_id: null, priority: "medium" }],
    });
  });
  it("guarda o rascunho por pessoa e apaga quando fica vazio", () => {
    saveRequestDraft("u1", { ...EMPTY_DRAFT, text: "oi" });
    expect(loadRequestDraft("u1").text).toBe("oi");
    expect(loadRequestDraft("u2")).toEqual(EMPTY_DRAFT);
    saveRequestDraft("u1", EMPTY_DRAFT);
    expect(localStorage.length).toBe(0);
    localStorage.setItem("sprintflow:pedido-gestor:u1", "{quebrado");
    expect(loadRequestDraft("u1")).toEqual(EMPTY_DRAFT);
  });
  it("recusa formatos que não lê", async () => {
    await expect(readRequestFile(new File(["x"], "a.doc"))).rejects.toThrow(".docx");
    await expect(readRequestFile(new File(["x"], "a.png"))).rejects.toThrow("Formato não aceito");
    // O jsdom não tem File.arrayBuffer.
    const bytes = new TextEncoder().encode("Atividade;Projeto\nCriar tela;Portal");
    const csv = Object.assign(new File([], "a.csv"), { arrayBuffer: async () => bytes.buffer });
    expect(await readRequestFile(csv)).toContain("Atividade: Criar tela");
  });
});

describe("resposta da IA", () => {
  it("arruma, tira repetidas e casa os nomes", () => {
    const items = readRequest({
      atividades: [
        { titulo: "Corrigir o login", projeto: "portal", responsavel: "Ana", prioridade: "critica", motivo: "cliente parado", duvida: 3 },
        { titulo: "corrigir o LOGIN" },
        { titulo: "x" },
        null,
      ],
    });
    expect(items).toHaveLength(1);
    expect(linkRequest(items, ctx)[0]).toMatchObject({ project_id: "p1", person_id: "ana", prioridade: "critica", duvida: "" });
    expect(readRequest("nada")).toEqual([]);
  });
  it("manda à IA só nomes, sem ids", () => {
    const p = requestPrompt({ projects: ["Portal"], people: ["Ana"] }, "pedido");
    expect(p).toContain("- Portal");
    expect(p).toContain("<<<\npedido\n>>>");
  });
});
