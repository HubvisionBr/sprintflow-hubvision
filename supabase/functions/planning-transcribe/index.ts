import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildVocabulary, chunkText, testConnection, transcribeChunk, type Provider, type TranscribeConfig } from "./providers.ts";

/**
 * Transcrição da gravação da reunião do Planning semanal.
 *
 * O navegador do Admin prepara o áudio em pedaços de ~5 min (Ogg Opus) e sobe para o
 * bucket privado planning-audio; cada pedaço vira uma linha em planning_audio_chunks.
 * Esta função pega os pedaços da fila, manda para a IA configurada (com os nomes das
 * pessoas e dos projetos como vocabulário), guarda o texto com o horário da reunião, apaga
 * o arquivo do pedaço e, quando todos ficam prontos, a gravação vira uma parte nova da
 * transcrição do projeto dela (finish_recording_if_ready).
 *
 * Modos (body JSON):
 *   { "mode": "cron" } → pg_cron a cada minuto (header x-cron-secret), só com a IA ligada.
 *   { "mode": "run" }  → Admin: "Transcrever agora" (mesmo trabalho do cron).
 *   { "mode": "test" } → Admin: confere se a chave funciona (não transcreve nada).
 *
 * `verify_jwt = false` em supabase/config.toml: a autenticação é feita aqui dentro.
 */

const TIME_BUDGET_MS = 100_000; // o plano gratuito corta a função em ~150 s

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type Settings = {
  enabled: boolean;
  transcribe_provider: Provider;
  transcribe_model: string;
  transcribe_base_url: string | null;
};

type Chunk = { recording_id: string; idx: number; start_seconds: number; storage_path: string; attempts: number };

async function loadConfig(admin: SupabaseClient): Promise<{ settings: Settings; cfg: TranscribeConfig | null }> {
  const { data, error } = await admin
    .from("ai_settings")
    .select("enabled, transcribe_provider, transcribe_model, transcribe_base_url")
    .maybeSingle();
  if (error || !data) throw new Error("Configuração da IA não encontrada (falta a migration 20261214000000?).");
  const settings = data as Settings;
  const { data: key } = await admin.rpc("ai_transcribe_key");
  const cfg = key
    ? {
        provider: settings.transcribe_provider,
        model: settings.transcribe_model,
        baseUrl: settings.transcribe_base_url,
        apiKey: String(key),
      }
    : null;
  return { settings, cfg };
}

/** Nomes das pessoas ativas e dos projetos ativos: ajudam a IA a escrever os nomes certo. */
async function loadVocabulary(admin: SupabaseClient) {
  const [{ data: projects }, { data: people }] = await Promise.all([
    admin.from("projects").select("name, status, project_type"),
    admin.from("profiles").select("display_name, is_active"),
  ]);
  return buildVocabulary([
    ...(projects ?? []).filter((p) => (p.status ?? "active") === "active").map((p) => p.name),
    ...(people ?? []).filter((p) => p.is_active !== false).map((p) => p.display_name),
  ]);
}

async function processOne(admin: SupabaseClient, cfg: TranscribeConfig, chunk: Chunk, vocabulary: string[]) {
  try {
    const { data: file, error: dlErr } = await admin.storage.from("planning-audio").download(chunk.storage_path);
    if (dlErr || !file) throw new Error(`arquivo do pedaço não encontrado (${dlErr?.message ?? "vazio"})`);
    const audio = new Uint8Array(await file.arrayBuffer());
    const result = await transcribeChunk(cfg, audio, `pedaco-${chunk.idx + 1}.ogg`, vocabulary);
    const text = chunkText(chunk.start_seconds, result);
    const { error: upErr } = await admin
      .from("planning_audio_chunks")
      .update({ status: "done", text, error: null, updated_at: new Date().toISOString() })
      .eq("recording_id", chunk.recording_id)
      .eq("idx", chunk.idx);
    if (upErr) throw upErr;
    await admin.storage.from("planning-audio").remove([chunk.storage_path]);
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    console.error("planning-transcribe chunk", chunk.recording_id, chunk.idx, message);
    await admin
      .from("planning_audio_chunks")
      .update({ status: "error", error: message, updated_at: new Date().toISOString() })
      .eq("recording_id", chunk.recording_id)
      .eq("idx", chunk.idx);
  }
  await admin.rpc("finish_recording_if_ready", { _recording_id: chunk.recording_id });
}

/** Um pedaço por vez até acabar a fila ou o tempo. */
async function runQueue(admin: SupabaseClient) {
  const { settings, cfg } = await loadConfig(admin);
  if (!settings.enabled) return { status: "disabled" };
  if (!cfg) return { status: "no_key" };
  const started = Date.now();
  let done = 0;
  let vocabulary: string[] | null = null;
  while (Date.now() - started < TIME_BUDGET_MS) {
    const { data, error } = await admin.rpc("claim_audio_chunks", { _limit: 1 });
    if (error) throw error;
    const chunk = (data as Chunk[] | null)?.[0];
    if (!chunk) break;
    vocabulary ??= await loadVocabulary(admin).catch(() => []);
    await processOne(admin, cfg, chunk, vocabulary);
    done++;
  }
  return { status: "ok", processed: done };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  let body: { mode?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "JSON inválido no corpo da requisição." }, 400);
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  if (body.mode === "cron") {
    const secret = req.headers.get("x-cron-secret");
    const { data: ok } = secret
      ? await admin.rpc("verify_planning_transcribe_cron_secret", { _secret: secret })
      : { data: false };
    if (!ok) return json({ error: "Não autorizado." }, 401);
    try {
      return json(await runQueue(admin));
    } catch (e) {
      console.error("planning-transcribe cron", e);
      return json({ error: e instanceof Error ? e.message : String(e) }, 500);
    }
  }

  if (body.mode !== "run" && body.mode !== "test") {
    return json({ error: 'Use "mode": "cron", "run" ou "test".' }, 400);
  }
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Não autorizado." }, 401);
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) return json({ error: "Não autorizado." }, 401);
  const { data: isAdmin } = await admin.rpc("has_role", { _user_id: userData.user.id, _role: "admin" });
  if (!isAdmin) return json({ error: "Apenas administradores." }, 403);

  try {
    if (body.mode === "test") {
      const { cfg } = await loadConfig(admin);
      if (!cfg) return json({ error: "Salve a chave da IA antes de testar." }, 400);
      const models = await testConnection(cfg);
      return json({ status: "ok", models });
    }
    const result = await runQueue(admin);
    if (result.status === "disabled") return json({ error: "A IA está desligada. Ligue em Configuração da IA." }, 400);
    if (result.status === "no_key") return json({ error: "Salve a chave da IA antes de transcrever." }, 400);
    return json(result);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 502);
  }
});
