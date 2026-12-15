import type { Json } from "@/integrations/supabase/types";

/**
 * O que o dev responde ao enviar uma atividade para teste, para o QA saber o que testar
 * (roadmap_items.qa_brief). São sempre 4 perguntas, todas obrigatórias; na volta de uma
 * reprovação a última troca: em vez do ponto de atenção, o que foi corrigido.
 */
export type QaBriefKey = "what" | "where" | "steps" | "attention" | "fixed";
export type QaBrief = Partial<Record<QaBriefKey, string>>;

/** O mesmo mínimo da trava do banco (roadmap_item_qa_brief_guard). */
export const QA_ANSWER_MIN = 10;

type Question = { key: QaBriefKey; question: string; label: string; placeholder: string; rows: number };

const what: Question = {
  key: "what",
  question: "O que foi feito?",
  label: "O que foi feito",
  placeholder: "Em palavras simples. Ex.: o relatório de horas agora pode ser filtrado por cliente.",
  rows: 2,
};
const where: Question = {
  key: "where",
  question: "Onde testar? Qual tela, relatório ou link?",
  label: "Onde testar",
  placeholder: "Ex.: Relatórios, Horas por cliente, com um usuário comum. Não escreva senhas aqui.",
  rows: 2,
};
const steps: Question = {
  key: "steps",
  question: "Qual o passo a passo e o que deve acontecer?",
  label: "Passo a passo e resultado esperado",
  placeholder: "Ex.: 1. Escolher um cliente. 2. Clicar em Gerar. Deve mostrar só as horas daquele cliente.",
  rows: 4,
};
const attention: Question = {
  key: "attention",
  question: "O que merece atenção ou pode ter sido afetado?",
  label: "Ponto de atenção",
  placeholder: "Ex.: conferir se a exportação em Excel continua igual. Se não houver, escreva o porquê.",
  rows: 2,
};
const fixed: Question = {
  key: "fixed",
  question: "O que foi corrigido desde a reprovação?",
  label: "O que foi corrigido",
  placeholder: "Responda ao motivo da reprovação.",
  rows: 2,
};

export const qaQuestions = (rejected: boolean): Question[] => [what, where, steps, rejected ? fixed : attention];

/** Lê o que está no banco, ignorando o que não for resposta. */
export function readQaBrief(raw: Json | null | undefined): QaBrief {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const brief: QaBrief = {};
  for (const { key } of [what, where, steps, attention, fixed]) {
    const v = raw[key];
    if (typeof v === "string" && v.trim()) brief[key] = v.trim();
  }
  return brief;
}

/** As respostas na ordem em que o QA lê: primeiro o que mudou desde a reprovação. */
export function qaAnswers(brief: QaBrief) {
  return [fixed, what, where, steps, attention].flatMap(({ key, label }) =>
    brief[key] ? [{ key, label, text: brief[key]! }] : []
  );
}

export const isAnswered = (text: string | undefined) => (text ?? "").trim().length >= QA_ANSWER_MIN;
