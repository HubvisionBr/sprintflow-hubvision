import { describe, expect, it } from "vitest";
import { isAnswered, qaAnswers, qaQuestions, readQaBrief } from "@/lib/qa-brief";

describe("perguntas do teste", () => {
  it("são sempre 4; depois de uma reprovação, a última é o que foi corrigido", () => {
    expect(qaQuestions(false).map((q) => q.key)).toEqual(["what", "where", "steps", "attention"]);
    expect(qaQuestions(true).map((q) => q.key)).toEqual(["what", "where", "steps", "fixed"]);
  });

  it("resposta vazia ou curta demais não vale", () => {
    expect(isAnswered(undefined)).toBe(false);
    expect(isAnswered("   ok      ")).toBe(false);
    expect(isAnswered("Tela de horas")).toBe(true);
  });

  it("lê do banco só as respostas e mostra primeiro o que foi corrigido", () => {
    const brief = readQaBrief({ what: " Filtro novo ", fixed: "Botão voltou", outra: "x", where: 3 });
    expect(brief).toEqual({ what: "Filtro novo", fixed: "Botão voltou" });
    expect(qaAnswers(brief).map((a) => a.label)).toEqual(["O que foi corrigido", "O que foi feito"]);
    expect(readQaBrief(null)).toEqual({});
    expect(readQaBrief([])).toEqual({});
  });
});
