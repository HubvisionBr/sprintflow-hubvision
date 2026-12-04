/**
 * Traduz a resposta de erro das funções de IA (planning-transcribe e planning-ai) numa frase
 * curta. Sem isso, a resposta crua do fornecedor (um JSON longo) virava só "A IA não respondeu".
 */
export function friendlyAiError(message: string): string {
  const raw = (message ?? "").trim();
  const who = raw.match(/^(O Google|A OpenAI|A Anthropic|O fornecedor)\b/)?.[1] ?? "O fornecedor da IA";

  if (/API_KEY_INVALID|API key not valid|invalid api key|incorrect api key|recusou a chave/i.test(raw)) {
    return `${who} recusou a chave. Confira se ela foi copiada inteira e salve de novo.`;
  }
  if (/respondeu 404|no longer available|is not found|not supported for generateContent|model_not_found/i.test(raw)) {
    return `${who} não liberou este modelo para a sua chave. Clique em "Testar conexão e ver modelos" e escolha um da lista.`;
  }
  if (/signal timed out|timed out|timeout|respondeu 50[234]/i.test(raw)) {
    return "A IA demorou demais para responder. Tente de novo ou escolha um modelo mais rápido.";
  }
  if (/pediu para esperar|respondeu 429|quota|rate limit/i.test(raw)) {
    return `${who} pediu para esperar (limite de uso ou sem crédito). Tente de novo em alguns minutos.`;
  }
  // Resposta longa do fornecedor: fica só o começo ("O Google respondeu 400").
  const head = raw.match(/^.{0,80}?respondeu \d{3}/)?.[0];
  if (head) return `${head}. Confira o modelo e a chave na Configuração da IA.`;
  return raw;
}
