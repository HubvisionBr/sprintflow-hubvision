import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@^0.136.0";
import { PHRASES_PROMPT, PHRASES_SCHEMA, phrasesQuestion, readPhrases } from "./phrases.ts";
import { HIGHLIGHTS_PROMPT, HIGHLIGHTS_SCHEMA, highlightsQuestion, readHighlights } from "./highlights.ts";
import type { WeeklyProject } from "./format.ts";

/**
 * Textos do PDF semanal, escritos pela IA já configurada em Configurações › IA (a mesma que
 * monta as atividades do Planning). O Admin é avisado antes do envio e pode trocar tudo.
 */

const OPENAI_URL = "https://api.openai.com/v1";
const GOOGLE_URL = "https://generativelanguage.googleapis.com/v1beta";
// No envio automático o pg_cron espera 120 s por tudo (IA, PDF e n8n).
const TIMEOUT_MS = 40_000;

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

/** Esperas antes de tentar de novo quando a IA está sobrecarregada (erro 5xx ou limite). */
const RETRY_WAITS_MS = [2_000, 5_000];

async function post(url: string, headers: Record<string, string>, body: unknown) {
  // Um prazo só para todas as tentativas.
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal,
    });
    if (res.ok) return await res.json();
    console.error("team-reports ia", res.status, (await res.text().catch(() => "")).slice(0, 300));
    if (res.status === 401 || res.status === 403) throw new AiError("A IA recusou a chave. Confira a Configuração da IA.");
    if ((res.status >= 500 || res.status === 429) && attempt < RETRY_WAITS_MS.length) {
      await new Promise((r) => setTimeout(r, RETRY_WAITS_MS[attempt]));
      continue;
    }
    if (res.status === 429) throw new AiError("A IA pediu para esperar (limite de uso). Tente de novo em alguns minutos.");
    if (res.status >= 500) throw new AiError("A IA está sobrecarregada agora. Tente de novo em alguns minutos.");
    throw new AiError(`A IA respondeu com erro (${res.status}). Tente de novo.`);
  }
}

async function ask(cfg: AiConfig, prompt: string, schema: unknown, question: string): Promise<string> {
  if (cfg.provider === "anthropic") {
    const client = new Anthropic({ apiKey: cfg.apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
    const msg = (await client.messages.create({
      model: cfg.model,
      max_tokens: 8000,
      system: prompt,
      messages: [{ role: "user", content: question }],
      output_config: { format: { type: "json_schema", schema } },
    } as never)) as unknown as { content: { type: string; text?: string }[] };
    return msg.content.map((b) => b.text ?? "").join("");
  }
  if (cfg.provider === "google") {
    const data = await post(
      `${GOOGLE_URL}/models/${encodeURIComponent(cfg.model)}:generateContent`,
      { "x-goog-api-key": cfg.apiKey },
      {
        systemInstruction: { parts: [{ text: prompt }] },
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
        { role: "system", content: prompt },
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
    const phrases = readPhrases(await ask(cfg, PHRASES_PROMPT, PHRASES_SCHEMA, phrasesQuestion(projects)), projects);
    if (!Object.keys(phrases).length) throw new AiError("A IA não devolveu nenhuma frase. Tente de novo.");
    return phrases;
  } catch (e) {
    if (e instanceof AiError) throw e;
    console.error("team-reports ia", e);
    throw new AiError("A IA não respondeu como esperado. Tente de novo.");
  }
}

/** As demandas principais da semana, no formato do campo da tela. */
export async function writeHighlights(admin: SupabaseClient, projects: WeeklyProject[]): Promise<string> {
  const { text: question, count } = highlightsQuestion(projects);
  if (!count) return "";
  const cfg = await loadConfig(admin);
  try {
    const text = readHighlights(await ask(cfg, HIGHLIGHTS_PROMPT, HIGHLIGHTS_SCHEMA, question), count);
    if (!text) throw new AiError("A IA não devolveu nenhuma demanda. Tente de novo.");
    return text;
  } catch (e) {
    if (e instanceof AiError) throw e;
    console.error("team-reports ia demandas", e);
    throw new AiError("A IA não respondeu como esperado. Tente de novo.");
  }
}

/** Frases e demandas juntas. Uma pode falhar sem derrubar a outra; só dá erro se as duas falharem. */
export async function writeWeeklyTexts(admin: SupabaseClient, projects: WeeklyProject[]) {
  const [phrases, highlights] = await Promise.allSettled([writePhrases(admin, projects), writeHighlights(admin, projects)]);
  if (phrases.status === "rejected" && highlights.status === "rejected") throw highlights.reason;
  const failed = [phrases, highlights].find((r): r is PromiseRejectedResult => r.status === "rejected");
  return {
    phrases: phrases.status === "fulfilled" ? phrases.value : {},
    highlights: highlights.status === "fulfilled" ? highlights.value : "",
    /** Motivo, quando só uma das partes falhou. */
    warning: failed ? (failed.reason instanceof Error ? failed.reason.message : String(failed.reason)) : null,
  };
}
