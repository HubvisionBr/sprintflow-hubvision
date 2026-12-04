/**
 * Fornecedores de transcrição (áudio → texto) do Planning semanal.
 *
 *   openai             → POST {https://api.openai.com/v1}/audio/transcriptions
 *   openai_compatible  → o mesmo formato num endereço escolhido pelo Admin (Groq, Azure…)
 *   google             → Gemini generateContent com o áudio junto (gemini-3.5-transcribe com a
 *                        configuração de transcrição; os outros Gemini com um pedido em texto)
 *
 * Sem dependência do Deno: as funções de texto são testadas no Vitest.
 */

export type Provider = "openai" | "google" | "openai_compatible";

export type TranscribeConfig = {
  provider: Provider;
  model: string;
  baseUrl: string | null;
  apiKey: string;
};

export type Segment = { start: number; text: string };
export type ChunkResult = { text: string; segments: Segment[] | null };

const OPENAI_URL = "https://api.openai.com/v1";
const GOOGLE_URL = "https://generativelanguage.googleapis.com/v1beta";

/** 3725 → "01:02:05" */
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return [h, m, r].map((n) => String(n).padStart(2, "0")).join(":");
}

export function openaiBase(cfg: Pick<TranscribeConfig, "provider" | "baseUrl">) {
  if (cfg.provider === "openai") return OPENAI_URL;
  const url = (cfg.baseUrl ?? "").trim().replace(/\/+$/, "");
  if (!/^https:\/\//i.test(url)) throw new Error("Endereço do fornecedor inválido: use https://…");
  return url;
}

/** Whisper devolve os trechos com tempo; os modelos gpt-4o-*-transcribe só o texto. */
export const wantsSegments = (model: string) => /whisper/i.test(model);

export const GEMINI_PROMPT =
  "Transcreva este áudio de uma reunião em português do Brasil, palavra por palavra, sem resumir e sem comentar. " +
  "Comece cada fala numa linha nova com o tempo no formato [mm:ss] contado do início deste áudio e, quando der para " +
  "saber, o nome de quem fala seguido de dois-pontos. Responda só com a transcrição.";

/** Modelo do Google feito só para transcrever (ex.: gemini-3.5-transcribe): usa a configuração própria. */
export const isGeminiTranscribeModel = (model: string) => /transcribe/i.test(model);

/**
 * Nomes que ajudam a IA a escrever certo (pessoas e projetos), sem repetir, até `max`.
 * O Gemini Transcribe recomenda listas de até ~100 termos.
 */
export function buildVocabulary(names: (string | null | undefined)[], max = 100) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names) {
    const name = (raw ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    const key = name.toLowerCase();
    if (name.length < 2 || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Corpo do pedido ao Gemini. Com o modelo de transcrição: português e vocabulário (o
 * vocabulário não combina com "quem fala" nem com horário por palavra, então ficam de fora;
 * o horário vem do início de cada pedaço). Com os outros modelos: o pedido em texto.
 * `plain` = sem vocabulário e sem idioma (segunda tentativa, se o Google recusar a primeira).
 */
export function geminiBody(model: string, audioBase64: string, vocabulary: string[], plain = false) {
  const audio = { inline_data: { mime_type: "audio/ogg", data: audioBase64 } };
  if (isGeminiTranscribeModel(model)) {
    const config: Record<string, unknown> = {};
    if (!plain) {
      config.languageCodes = ["pt-BR"];
      if (vocabulary.length) config.customVocabulary = vocabulary;
    }
    return {
      contents: [{ parts: [audio] }],
      ...(Object.keys(config).length ? { generationConfig: { audioTranscriptionConfig: config } } : {}),
    };
  }
  const hint = vocabulary.length && !plain ? ` Nomes que podem aparecer: ${vocabulary.join(", ")}.` : "";
  const generationConfig: Record<string, unknown> = { temperature: 0 };
  // Gemini 2.5 Flash "pensa" antes de responder por padrão: na transcrição só atrasa.
  if (/2\.5-flash/i.test(model) && !plain) generationConfig.thinkingConfig = { thinkingBudget: 0 };
  return { contents: [{ parts: [{ text: GEMINI_PROMPT + hint }, audio] }], generationConfig };
}

/** Texto da resposta do Gemini (texto comum ou o bloco de transcrição do modelo Transcribe). */
export function geminiText(data: unknown) {
  const parts = ((data as { candidates?: { content?: { parts?: unknown[] } }[] })?.candidates?.[0]?.content?.parts ?? []) as Record<
    string,
    unknown
  >[];
  return parts
    .map((p) => {
      if (typeof p.text === "string") return p.text;
      const t = (p.audioTranscription ?? p.audio_transcription) as { text?: unknown } | undefined;
      return typeof t?.text === "string" ? t.text : "";
    })
    .join("");
}

/**
 * Texto do pedaço com o horário da reunião inteira: cada trecho vira "[hh:mm:ss] texto".
 * Sem trechos, os tempos [mm:ss] do texto (Gemini) são somados ao início do pedaço; sem
 * nenhum tempo, a primeira linha ganha o início do pedaço.
 */
export function chunkText(startSeconds: number, result: ChunkResult) {
  if (result.segments?.length) {
    return result.segments
      .map((s) => ({ t: clock(startSeconds + s.start), text: s.text.trim() }))
      .filter((s) => s.text)
      .map((s) => `[${s.t}] ${s.text}`)
      .join("\n");
  }
  const text = result.text.trim();
  if (!text) return "";
  let found = false;
  const shifted = text.replace(/\[(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\]/g, (_m, h, m, s) => {
    found = true;
    return `[${clock(startSeconds + Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s))}]`;
  });
  return found ? shifted : `[${clock(startSeconds)}] ${text}`;
}

function base64(bytes: Uint8Array) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function failure(res: Response, who: string) {
  const detail = (await res.text().catch(() => "")).slice(0, 300);
  if (res.status === 401 || res.status === 403) return new Error(`${who} recusou a chave (${res.status}). Confira a chave da IA.`);
  if (res.status === 429) return new Error(`${who} pediu para esperar (limite de uso ou sem crédito).`);
  return new Error(`${who} respondeu ${res.status}${detail ? `: ${detail}` : ""}`);
}

/** Transcreve um pedaço de áudio (Ogg Opus). `vocabulary`: nomes de pessoas e projetos. */
export async function transcribeChunk(
  cfg: TranscribeConfig,
  audio: Uint8Array,
  fileName: string,
  vocabulary: string[] = []
): Promise<ChunkResult> {
  if (cfg.provider === "google") {
    const data64 = base64(audio);
    const call = (plain: boolean) =>
      fetch(`${GOOGLE_URL}/models/${encodeURIComponent(cfg.model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.apiKey },
        body: JSON.stringify(geminiBody(cfg.model, data64, vocabulary, plain)),
        signal: AbortSignal.timeout(110_000),
      });
    let res = await call(false);
    // Recusou a configuração (vocabulário/idioma/raciocínio)? Tenta de novo só com o áudio.
    if (res.status === 400) {
      console.error("planning-transcribe: Google recusou a configuração, tentando sem ela:", (await res.text().catch(() => "")).slice(0, 300));
      res = await call(true);
    }
    if (!res.ok) throw await failure(res, "O Google");
    return { text: geminiText(await res.json()), segments: null };
  }

  const form = new FormData();
  form.append("file", new Blob([audio], { type: "audio/ogg" }), fileName);
  form.append("model", cfg.model);
  form.append("language", "pt");
  form.append("response_format", wantsSegments(cfg.model) ? "verbose_json" : "json");
  const res = await fetch(`${openaiBase(cfg)}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.apiKey}` },
    body: form,
    signal: AbortSignal.timeout(110_000),
  });
  if (!res.ok) throw await failure(res, cfg.provider === "openai" ? "A OpenAI" : "O fornecedor");
  const data = await res.json();
  const segments = Array.isArray(data?.segments)
    ? data.segments.map((s: { start?: number; text?: string }) => ({ start: Number(s.start ?? 0), text: String(s.text ?? "") }))
    : null;
  return { text: String(data?.text ?? ""), segments };
}

/** Modelos da lista do fornecedor (só os que geram conteúdo, no Google), em ordem. */
export function modelIds(provider: Provider, data: unknown) {
  if (provider === "google") {
    const list = ((data as { models?: unknown[] })?.models ?? []) as { name?: string; supportedGenerationMethods?: string[] }[];
    return list
      .filter((m) => typeof m.name === "string" && (!m.supportedGenerationMethods || m.supportedGenerationMethods.includes("generateContent")))
      .map((m) => m.name!.replace(/^models\//, ""))
      .sort();
  }
  const list = ((data as { data?: unknown[] })?.data ?? []) as { id?: string }[];
  return list.map((m) => m.id).filter((id): id is string => typeof id === "string").sort();
}

/** Confere se a chave funciona, sem gastar transcrição, e devolve os modelos que ela libera. */
export async function testConnection(cfg: TranscribeConfig) {
  const res =
    cfg.provider === "google"
      ? await fetch(`${GOOGLE_URL}/models?pageSize=1000`, { headers: { "x-goog-api-key": cfg.apiKey }, signal: AbortSignal.timeout(20_000) })
      : await fetch(`${openaiBase(cfg)}/models`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw await failure(res, cfg.provider === "google" ? "O Google" : cfg.provider === "openai" ? "A OpenAI" : "O fornecedor");
  return modelIds(cfg.provider, await res.json().catch(() => null));
}
