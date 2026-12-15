import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@^0.136.0";
import { PHRASES_PROMPT, PHRASES_SCHEMA, phrasesQuestion, readPhrases } from "./phrases.ts";
import type { WeeklyProject } from "./format.ts";

/**
 * Frases do PDF semanal, escritas pela IA já configurada em Configurações › IA (a mesma que
 * monta as atividades do Planning). O Admin revisa antes: nada daqui vai direto para o grupo.
 */

const OPENAI_URL = "https://api.openai.com/v1";
const GOOGLE_URL = "https://generativelanguage.googleapis.com/v1beta";
const TIMEOUT_MS = 60_000;

/** Erro com uma explicação para o Admin. */
export class AiError extends Error {}

type AiConfig = { provider: string; model: string; baseUrl: string | null; apiKey: string };

async function loadConfig(admin: SupabaseClient): Promise<AiConfig> {
  const { data: s } = await admin.from("ai_settings").select("*").maybeSingle();
  if (!s) throw new AiError("Configure a IA em Configurações antes de pedir as frases.");
  const same = s.plan_provider === "same";
  const provider = (same ? s.transcribe_provider : s.plan_provider) as string;
  const model = (s.plan_model as string | null)?.trim() || (provider === "google" ? "gemini-3.5-flash-lite" : "");
  const { data: ownKey } = await admin.rpc("ai_plan_key");
  let apiKey = (ownKey as string | null) ?? null;
  if (!apiKey && provider === s.transcribe_provider) {
    const { data } = await admin.rpc("ai_transcribe_key");
    apiKey = (data as string | null) ?? null;
  }
  if (!model || /transcribe/i.test(model)) {
    throw new AiError("Escolha um modelo de texto em Configuração da IA › Montar as atividades.");
  }
  if (!apiKey) throw new AiError("Salve a chave da IA que monta as atividades.");
  return { provider, model, baseUrl: same ? s.transcribe_base_url : s.plan_base_url, apiKey };
}

async function post(url: string, headers: Record<string, string>, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.ok) return await res.json();
  console.error("team-reports ia", res.status, (await res.text().catch(() => "")).slice(0, 300));
  if (res.status === 401 || res.status === 403) throw new AiError("A IA recusou a chave. Confira a Configuração da IA.");
  if (res.status === 429) throw new AiError("A IA pediu para esperar (limite de uso). Tente de novo em alguns minutos.");
  throw new AiError(`A IA respondeu com erro (${res.status}). Tente de novo.`);
}

async function ask(cfg: AiConfig, question: string): Promise<string> {
  if (cfg.provider === "anthropic") {
    const client = new Anthropic({ apiKey: cfg.apiKey, timeout: TIMEOUT_MS, maxRetries: 1 });
    const msg = (await client.messages.create({
      model: cfg.model,
      max_tokens: 8000,
      system: PHRASES_PROMPT,
      messages: [{ role: "user", content: question }],
      output_config: { format: { type: "json_schema", schema: PHRASES_SCHEMA } },
    } as never)) as unknown as { content: { type: string; text?: string }[] };
    return msg.content.map((b) => b.text ?? "").join("");
  }
  if (cfg.provider === "google") {
    const data = await post(
      `${GOOGLE_URL}/models/${encodeURIComponent(cfg.model)}:generateContent`,
      { "x-goog-api-key": cfg.apiKey },
      {
        systemInstruction: { parts: [{ text: PHRASES_PROMPT }] },
        contents: [{ role: "user", parts: [{ text: question }] }],
        generationConfig: { temperature: 0.3, responseMimeType: "application/json" },
      }
    );
    return (data?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
  }
  const base = cfg.provider === "openai" ? OPENAI_URL : (cfg.baseUrl ?? "").replace(/\/+$/, "");
  if (!/^https:\/\//i.test(base)) throw new AiError("Informe o endereço da API do fornecedor na Configuração da IA.");
  const data = await post(
    `${base}/chat/completions`,
    { Authorization: `Bearer ${cfg.apiKey}` },
    {
      model: cfg.model,
      temperature: 0.3,
      messages: [
        { role: "system", content: PHRASES_PROMPT },
        { role: "user", content: question },
      ],
      response_format: { type: "json_object" },
    }
  );
  return String(data?.choices?.[0]?.message?.content ?? "");
}

/** Uma frase por projeto: { id do projeto: frase }. */
export async function writePhrases(admin: SupabaseClient, projects: WeeklyProject[]): Promise<Record<string, string>> {
  if (!projects.length) return {};
  const cfg = await loadConfig(admin);
  try {
    const phrases = readPhrases(await ask(cfg, phrasesQuestion(projects)), projects);
    if (!Object.keys(phrases).length) throw new AiError("A IA não devolveu nenhuma frase. Tente de novo.");
    return phrases;
  } catch (e) {
    if (e instanceof AiError) throw e;
    console.error("team-reports ia", e);
    throw new AiError("A IA não respondeu como esperado. Tente de novo.");
  }
}
