import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { friendlyAiError } from "@/lib/ai-errors";

/** Configuração da IA (só Admin). A chave nunca vem para a tela: só key_hint ("••••1234"). */
export type AiSettings = Tables<"ai_settings">;
export type Recording = Tables<"planning_recordings">;
export type AudioChunk = Tables<"planning_audio_chunks">;

export type AiProvider = "openai" | "google" | "openai_compatible";

export const AI_PROVIDERS: { value: AiProvider; label: string; models: { id: string; hint: string }[] }[] = [
  {
    value: "openai",
    label: "OpenAI",
    models: [
      { id: "whisper-1", hint: "com o horário de cada fala (recomendado)" },
      { id: "gpt-4o-mini-transcribe", hint: "mais barato, sem horário por fala" },
      { id: "gpt-4o-transcribe", hint: "mais preciso, sem horário por fala" },
    ],
  },
  {
    value: "google",
    label: "Google (Gemini)",
    models: [
      { id: "gemini-3.5-transcribe", hint: "feito para transcrever, usa os nomes do time (recomendado)" },
      { id: "gemini-3.5-flash-lite", hint: "modelo geral, com horário aproximado por fala" },
    ],
  },
  {
    value: "openai_compatible",
    label: "Compatível com OpenAI",
    models: [{ id: "whisper-large-v3", hint: "ex.: Groq" }],
  },
];

export async function fetchAiSettings() {
  const { data, error } = await supabase.from("ai_settings").select("*").maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveAiSettings(patch: Partial<Pick<AiSettings, "enabled" | "transcribe_provider" | "transcribe_model" | "transcribe_base_url">>) {
  const { error } = await supabase.from("ai_settings").update(patch).eq("id", true);
  if (error) throw error;
}

/** Grava a chave no cofre (texto vazio apaga). Devolve o final dela. */
export async function saveAiKey(key: string) {
  const { data, error } = await supabase.rpc("set_ai_transcribe_key", { _key: key });
  if (error) throw error;
  return (data as string | null) ?? null;
}

async function callTranscribe(mode: "test" | "run") {
  const { data, error } = await supabase.functions.invoke("planning-transcribe", { body: { mode } });
  if (error) {
    // A função responde { error } com a explicação; o supabase-js põe o corpo em error.context.
    const ctx = (error as { context?: Response }).context;
    const body = ctx && typeof ctx.json === "function" ? await ctx.json().catch(() => null) : null;
    throw new Error(friendlyAiError(body?.error ?? error.message));
  }
  return data as { status: string; processed?: number; models?: string[] };
}

/** Confere a chave da transcrição e devolve os modelos que ela libera. */
export const testAiConnection = () => callTranscribe("test");
export const transcribeNow = () => callTranscribe("run");

/** Modelo do Google feito só para transcrever (não serve para montar as atividades). */
export const isTranscribeOnlyModel = (model: string) => /transcribe/i.test(model);

// ------------------------------------------------------------
// Gravação e pedaços
// ------------------------------------------------------------

/** Gravações do planning (de todos os projetos), da mais nova para a mais antiga. */
export async function fetchRecordings(planningId: string) {
  const { data, error } = await supabase
    .from("planning_recordings")
    .select("*")
    .eq("planning_id", planningId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Recording[];
}

export async function fetchChunks(recordingId: string) {
  const { data, error } = await supabase
    .from("planning_audio_chunks")
    .select("recording_id, idx, start_seconds, duration_seconds, status, attempts, error, updated_at")
    .eq("recording_id", recordingId)
    .order("idx");
  if (error) throw error;
  return (data ?? []) as Omit<AudioChunk, "text" | "storage_path">[];
}

/** Gravação nova de um projeto da pauta (null = Assuntos gerais). */
export async function createRecording(planningId: string, projectId: string | null, file: File) {
  const { data, error } = await supabase
    .from("planning_recordings")
    .insert({ planning_id: planningId, project_id: projectId, file_name: file.name, file_size: file.size })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

/** Gravação feita na hora pelo microfone (gravador do SprintFlow). */
export async function createLiveRecording(planningId: string, projectId: string | null, name: string) {
  const { data, error } = await supabase
    .from("planning_recordings")
    .insert({ planning_id: planningId, project_id: projectId, file_name: name, file_size: 0, source: "live" })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

/**
 * Gravação ao vivo que parou no meio (página fechada, internet caiu): manda transcrever o
 * que já subiu. Devolve quantos pedaços havia (0 = nada para transcrever).
 */
export async function closeInterruptedRecording(recordingId: string) {
  const chunks = await fetchChunks(recordingId);
  if (!chunks.length) return 0;
  const last = chunks[chunks.length - 1];
  await queueRecording(recordingId, { chunks: chunks.length, durationSeconds: last.start_seconds + last.duration_seconds });
  return chunks.length;
}

export const chunkPath =(planningId: string, recordingId: string, idx: number) =>
  `${planningId}/${recordingId}/${String(idx).padStart(3, "0")}.ogg`;

/** Sobe um pedaço e põe na fila (refazer o mesmo pedaço substitui). */
export async function uploadChunk(
  planningId: string,
  recordingId: string,
  c: { idx: number; startSeconds: number; durationSeconds: number; blob: Blob }
) {
  const path = chunkPath(planningId, recordingId, c.idx);
  for (let attempt = 1; ; attempt++) {
    const { error } = await supabase.storage.from("planning-audio").upload(path, c.blob, { contentType: "audio/ogg", upsert: true });
    if (!error) break;
    if (attempt >= 3) throw new Error(`Falha ao enviar o pedaço ${c.idx + 1}: ${error.message}`);
    await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
  const { error } = await supabase.from("planning_audio_chunks").upsert(
    {
      recording_id: recordingId,
      idx: c.idx,
      start_seconds: c.startSeconds,
      duration_seconds: c.durationSeconds,
      storage_path: path,
      status: "uploaded",
      attempts: 0,
      error: null,
      text: null,
    },
    { onConflict: "recording_id,idx" }
  );
  if (error) throw error;
}

/** Tudo enviado: a gravação entra na fila de transcrição. */
export async function queueRecording(recordingId: string, info: { chunks: number; durationSeconds: number }) {
  const { error } = await supabase
    .from("planning_recordings")
    .update({ status: "queued", chunk_count: info.chunks, duration_seconds: info.durationSeconds, error: null })
    .eq("id", recordingId);
  if (error) throw error;
}

/** Tenta de novo os pedaços que deram erro. */
export async function retryFailedChunks(recordingId: string) {
  const { error } = await supabase
    .from("planning_audio_chunks")
    .update({ status: "uploaded", attempts: 0, error: null })
    .eq("recording_id", recordingId)
    .eq("status", "error");
  if (error) throw error;
  const { error: e2 } = await supabase.from("planning_recordings").update({ status: "queued", error: null }).eq("id", recordingId);
  if (e2) throw e2;
}

/** Cancela/apaga a gravação: tira os arquivos que ainda existem e a fila. */
export async function deleteRecording(planningId: string, recordingId: string) {
  const { data: files } = await supabase.storage.from("planning-audio").list(`${planningId}/${recordingId}`, { limit: 1000 });
  if (files?.length) {
    await supabase.storage.from("planning-audio").remove(files.map((f) => `${planningId}/${recordingId}/${f.name}`));
  }
  const { error } = await supabase.from("planning_recordings").delete().eq("id", recordingId);
  if (error) throw error;
}

/** Resumo da fila: quantos prontos, esperando, com erro. */
export function chunkSummary(chunks: Pick<AudioChunk, "status" | "attempts">[]) {
  let done = 0;
  let waiting = 0;
  let failed = 0;
  for (const c of chunks) {
    if (c.status === "done") done++;
    else if (c.status === "error" && c.attempts >= 3) failed++;
    else waiting++;
  }
  return { done, waiting, failed, total: chunks.length };
}

/** "1h 05min" a partir de segundos. */
export function durationLabel(seconds: number) {
  // Menos de meio minuto ficava "0 min": aí mostra os segundos.
  if (seconds < 30) return `${Math.max(1, Math.round(seconds))} s`;
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h ${String(r).padStart(2, "0")}min` : `${h}h`;
}
