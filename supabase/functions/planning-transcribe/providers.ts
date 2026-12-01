/**
 * Fornecedores de transcrição (áudio → texto) do Planning semanal.
 *
 *   openai             → POST {https://api.openai.com/v1}/audio/transcriptions
 *   openai_compatible  → o mesmo formato num endereço escolhido pelo Admin (Groq, Azure…)
 *   google             → Gemini generateContent com o áudio junto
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

/** Transcreve um pedaço de áudio (Ogg Opus). */
export async function transcribeChunk(cfg: TranscribeConfig, audio: Uint8Array, fileName: string): Promise<ChunkResult> {
  if (cfg.provider === "google") {
    const res = await fetch(`${GOOGLE_URL}/models/${encodeURIComponent(cfg.model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: GEMINI_PROMPT }, { inline_data: { mime_type: "audio/ogg", data: base64(audio) } }] }],
        generationConfig: { temperature: 0 },
      }),
      signal: AbortSignal.timeout(110_000),
    });
    if (!res.ok) throw await failure(res, "O Google");
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts ?? [];
    const text = parts.map((p: { text?: string }) => p.text ?? "").join("");
    return { text, segments: null };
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

/** Confere se a chave funciona, sem gastar transcrição (lista os modelos). */
export async function testConnection(cfg: TranscribeConfig) {
  const res =
    cfg.provider === "google"
      ? await fetch(`${GOOGLE_URL}/models?pageSize=1`, { headers: { "x-goog-api-key": cfg.apiKey }, signal: AbortSignal.timeout(20_000) })
      : await fetch(`${openaiBase(cfg)}/models`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw await failure(res, cfg.provider === "google" ? "O Google" : cfg.provider === "openai" ? "A OpenAI" : "O fornecedor");
}
