import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@^0.136.0";
import {
  ACTIVITY_SCHEMA,
  DEFAULT_PLAN_MODEL,
  SYSTEM_PROMPT,
  blockPrompt,
  blockReading,
  dedupeByTitle,
  fold,
  joinNotes,
  joinParts,
  mergePrompt,
  parseJsonLoose,
  planningPeople,
  readReading,
  splitBlocks,
  toDraft,
  type Activity,
  type Person,
  type PromptContext,
  type Provider,
} from "./logic.ts";
import { MAX_REQUEST_CHARS, REQUEST_SCHEMA, REQUEST_SYSTEM_PROMPT, linkRequest, readRequest, requestPrompt } from "./request.ts";

/**
 * A IA lê a transcrição da reunião do planning e sugere as atividades da semana.
 *
 * A reunião é dividida por projeto (pauta): a IA lê um projeto por vez (ou os Assuntos
 * gerais). Cada leitura é um pedido (planning_ai_jobs.project_id).
 *
 *   cron  → pg_cron a cada minuto: começa sozinha a leitura dos projetos com transcrição
 *           nova (planning_ai_due) e continua a fila (um bloco por vez).
 *   start → Admin clicou em "Gerar de novo" num projeto: corta a transcrição dele em blocos
 *           (~30 min de conversa) e cria o pedido.
 *   run   → Admin: "continuar agora".
 *   test  → Admin: confere se a IA que monta as atividades responde.
 *   split → Gestor ou Admin: separa um pedido em atividades e devolve na hora, sem gravar nada.
 *   Quando todos os blocos ficam prontos: junta, tira repetidas, casa projeto e pessoa e
 *   grava as sugestões ("a revisar"), trocando só as sugestões ainda não revisadas daquele
 *   mesmo projeto da pauta. Grava também o resumo e as decisões do projeto
 *   (planning_meeting_notes.ai_*); a versão editada pelo Admin não é tocada.
 *
 * Fornecedor e modelo vêm de ai_settings (parte "Montar as atividades"); a chave, do cofre.
 * `verify_jwt = false` em supabase/config.toml: a autenticação é feita aqui dentro.
 */

// Só começa uma chamada nova à IA nos primeiros 30 s: cada chamada pode levar até ~110 s
// e a função é cortada em ~150 s. O resto fica para o próximo minuto (pg_cron).
const START_WINDOW_MS = 30_000;
const MAX_MERGE_CANDIDATES = 150;
const MAX_AUTO_STARTS = 5;
const OPENAI_URL = "https://api.openai.com/v1";
const GOOGLE_URL = "https://generativelanguage.googleapis.com/v1beta";
// Modelos Claude com recusa resolvida no servidor (fallbacks: "default").
const CLAUDE_WITH_FALLBACK = ["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"];

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type PlanConfig = { provider: Provider; model: string; baseUrl: string | null; apiKey: string };

/** Erro com uma explicação para o Admin (vira 400, não 502). */
class UserError extends Error {}

// ------------------------------------------------------------
// Configuração
// ------------------------------------------------------------

async function loadConfig(admin: SupabaseClient): Promise<{ enabled: boolean; cfg: PlanConfig | null; problem: string | null }> {
  const { data: s, error } = await admin.from("ai_settings").select("*").maybeSingle();
  if (error || !s) throw new Error("Configuração da IA não encontrada (falta a migration 20261216000000?).");
  const same = s.plan_provider === "same";
  const provider = (same ? s.transcribe_provider : s.plan_provider) as Provider;
  const model = (s.plan_model as string)?.trim() || DEFAULT_PLAN_MODEL[provider];
  const baseUrl = same ? s.transcribe_base_url : s.plan_base_url;
  const { data: ownKey } = await admin.rpc("ai_plan_key");
  let apiKey = (ownKey as string | null) ?? null;
  if (!apiKey && provider === s.transcribe_provider) {
    const { data: tKey } = await admin.rpc("ai_transcribe_key");
    apiKey = (tKey as string | null) ?? null;
  }
  let problem: string | null = null;
  if (!model) problem = "Escolha o modelo em Configuração da IA › Montar as atividades.";
  else if (/transcribe/i.test(model)) problem = "O modelo de Montar as atividades só transcreve áudio. Escolha um modelo de texto (ex.: gemini-3.5-flash-lite).";
  else if (!apiKey) problem = "Salve a chave da IA que monta as atividades.";
  else if (provider === "openai_compatible" && !/^https:\/\//i.test(baseUrl ?? "")) problem = "Informe o endereço da API do fornecedor.";
  return { enabled: !!s.enabled, cfg: problem ? null : { provider, model, baseUrl, apiKey: apiKey! }, problem };
}

// ------------------------------------------------------------
// Chamada à IA (uma pergunta, resposta em JSON)
// ------------------------------------------------------------

async function failure(res: Response, who: string) {
  const detail = (await res.text().catch(() => "")).slice(0, 300);
  if (res.status === 401 || res.status === 403) return new Error(`${who} recusou a chave (${res.status}).`);
  if (res.status === 429) return new Error(`${who} pediu para esperar (limite de uso ou sem crédito).`);
  return new Error(`${who} respondeu ${res.status}${detail ? `: ${detail}` : ""}`);
}

const PLANNING_ASK = { system: SYSTEM_PROMPT, schema: ACTIVITY_SCHEMA as object };

async function askJson(cfg: PlanConfig, user: string, ask = PLANNING_ASK): Promise<unknown> {
  if (cfg.provider === "anthropic") {
    const client = new Anthropic({ apiKey: cfg.apiKey, timeout: 110_000, maxRetries: 1 });
    const params = {
      model: cfg.model,
      max_tokens: 16000,
      system: ask.system,
      messages: [{ role: "user" as const, content: user }],
      output_config: { format: { type: "json_schema" as const, schema: ask.schema } },
    };
    try {
      // Com os modelos que aceitam, uma recusa é refeita no servidor por outro modelo.
      const msg = CLAUDE_WITH_FALLBACK.includes(cfg.model)
        ? await client.beta.messages.create({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } as never)
        : await client.messages.create(params as never);
      const m = msg as unknown as { stop_reason: string; content: { type: string; text?: string }[] };
      if (m.stop_reason === "refusal") throw new Error("O Claude recusou este trecho.");
      if (m.stop_reason === "max_tokens") throw new Error("A resposta do Claude ficou grande demais para este trecho.");
      const text = m.content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
      return parseJsonLoose(text);
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
        throw new Error("O Claude recusou a chave. Confira a chave da IA.");
      }
      if (e instanceof Anthropic.RateLimitError) throw new Error("O Claude pediu para esperar (limite de uso).");
      if (e instanceof Anthropic.APIError) throw new Error(`O Claude respondeu ${e.status}: ${e.message.slice(0, 200)}`);
      throw e;
    }
  }

  if (cfg.provider === "google") {
    // Com o esquema da resposta (mais confiável); se o modelo não aceitar, pede só "JSON".
    const call = (withSchema: boolean) =>
      fetch(`${GOOGLE_URL}/models/${encodeURIComponent(cfg.model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: ask.system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
            ...(withSchema ? { responseJsonSchema: ask.schema } : {}),
          },
        }),
        signal: AbortSignal.timeout(110_000),
      });
    let res = await call(true);
    if (res.status === 400) {
      console.error("planning-ai: Google recusou o esquema, tentando sem ele:", (await res.text().catch(() => "")).slice(0, 300));
      res = await call(false);
    }
    if (!res.ok) throw await failure(res, "O Google");
    const data = await res.json();
    const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
    return parseJsonLoose(text);
  }

  // OpenAI e compatíveis: chat/completions. Na OpenAI, com o esquema; nos outros, só "JSON".
  const base = cfg.provider === "openai" ? OPENAI_URL : (cfg.baseUrl ?? "").replace(/\/+$/, "");
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.model,
      temperature: 0.2,
      messages: [
        { role: "system", content: ask.system },
        { role: "user", content: user },
      ],
      response_format:
        cfg.provider === "openai"
          ? { type: "json_schema", json_schema: { name: "atividades", strict: true, schema: ask.schema } }
          : { type: "json_object" },
    }),
    signal: AbortSignal.timeout(110_000),
  });
  if (!res.ok) throw await failure(res, cfg.provider === "openai" ? "A OpenAI" : "O fornecedor");
  const data = await res.json();
  return parseJsonLoose(String(data?.choices?.[0]?.message?.content ?? ""));
}

// ------------------------------------------------------------
// Pauta: cada projeto (ou os Assuntos gerais, project_id NULL) é lido separado
// ------------------------------------------------------------

/** Pedidos da IA do mesmo planning e da mesma parte da pauta. */
async function groupJobIds(admin: SupabaseClient, planningId: string, projectId: string | null) {
  let q = admin.from("planning_ai_jobs").select("id").eq("planning_id", planningId);
  q = projectId ? q.eq("project_id", projectId) : q.is("project_id", null);
  const { data } = await q;
  return (data ?? []).map((j) => j.id as string);
}

/** Contexto do planning (projetos, pessoas, o que já está no planning) para uma parte da pauta. */
async function loadContext(admin: SupabaseClient, planningId: string, projectId: string | null) {
  const [{ data: p }, { data: projects }, { data: profiles }, { data: drafts }, groupIds] = await Promise.all([
    // "*": o banco pode ainda não ter a coluna participants.
    admin.from("weekly_plannings").select("*").eq("id", planningId).maybeSingle(),
    admin.from("projects").select("id, name, project_type, status"),
    admin.from("profiles").select("id, display_name, email, is_active"),
    admin.from("planning_drafts").select("title, source, review_status, decision, ai_job_id").eq("planning_id", planningId),
    groupJobIds(admin, planningId, projectId),
  ]);
  if (!p) throw new Error("Planning não encontrado.");
  const start = new Date(`${p.week_start}T12:00:00Z`);
  // O planning pode durar mais (ou menos) que uma semana: o fim vem da linha.
  const end = p.week_end ? new Date(`${p.week_end}T12:00:00Z`) : new Date(start.getTime() + 4 * 86_400_000);
  const dm = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  // Com participantes escolhidos, a IA só conhece (e só sugere) quem participa do planning.
  const people: Person[] = planningPeople(profiles ?? [], p.participants)
    .map((x) => ({ id: x.id, name: (x.display_name || x.email || "").trim(), email: x.email }))
    .filter((x) => x.name);
  const active = (projects ?? []).filter((x) => x.project_type !== "log" && (x.status ?? "active") === "active").map((x) => ({ id: x.id, name: x.name }));
  const scope = projectId ? (projects ?? []).find((x) => x.id === projectId) : null;
  const sameGroup = new Set(groupIds);
  const ctx: PromptContext = {
    weekLabel: `${dm(start)} a ${dm(end)}`,
    notes: p.notes,
    projects: active,
    people,
    // Fica de fora o que vai ser trocado (sugestões ainda a revisar desta mesma parte da pauta).
    existingTitles: (drafts ?? [])
      .filter((d) => d.decision !== "backlog" && !(d.source === "ai" && d.review_status === "pending" && d.ai_job_id && sameGroup.has(d.ai_job_id)))
      .map((d) => d.title)
      .slice(0, 300),
    topic: { project: scope ? { id: scope.id, name: scope.name } : null },
  };
  return { planning: p, ctx, groupIds };
}

/** Cria o pedido de leitura de uma parte da pauta (todas as partes da transcrição dela juntas). */
async function startJob(admin: SupabaseClient, cfg: PlanConfig, planningId: string, projectId: string | null, userId: string | null) {
  let q = admin.from("planning_transcripts").select("content, file_name").eq("planning_id", planningId).order("created_at");
  q = projectId ? q.eq("project_id", projectId) : q.is("project_id", null);
  const { data: parts, error } = await q;
  if (error) throw error;
  const blocks = parts?.length ? splitBlocks(joinParts(parts)) : [];
  if (!blocks.length) throw new UserError("Esta parte da pauta ainda não tem transcrição.");

  // Um pedido por vez em cada parte da pauta: o anterior (se ainda rodando) é cancelado.
  let cancel = admin
    .from("planning_ai_jobs")
    .update({ status: "error", error: "Substituído por um pedido novo.", finished_at: new Date().toISOString() })
    .eq("planning_id", planningId)
    .in("status", ["queued", "merging"]);
  cancel = projectId ? cancel.eq("project_id", projectId) : cancel.is("project_id", null);
  await cancel;

  const { data: job, error: jobErr } = await admin
    .from("planning_ai_jobs")
    .insert({ planning_id: planningId, project_id: projectId, blocks_total: blocks.length, provider: cfg.provider, model: cfg.model, created_by: userId })
    .select("id")
    .single();
  if (jobErr) throw jobErr;
  const { error: bErr } = await admin.from("planning_ai_blocks").insert(blocks.map((content, idx) => ({ job_id: job.id, idx, content })));
  if (bErr) throw bErr;
  return { job_id: job.id as string, blocks: blocks.length };
}

/** Projetos da pauta com transcrição nova: começa a leitura sozinha. */
async function autoStart(admin: SupabaseClient, cfg: PlanConfig) {
  const { data, error } = await admin.rpc("planning_ai_due");
  if (error) {
    console.error("planning-ai due", error.message);
    return 0;
  }
  let started = 0;
  for (const g of ((data ?? []) as { planning_id: string; project_id: string | null }[]).slice(0, MAX_AUTO_STARTS)) {
    try {
      await startJob(admin, cfg, g.planning_id, g.project_id, null);
      started++;
    } catch (e) {
      // Registra a falha como um pedido com erro: assim não tenta de novo a cada minuto.
      const message = (e instanceof Error ? e.message : String(e)).slice(0, 500);
      console.error("planning-ai auto start", g.planning_id, g.project_id, message);
      await admin.from("planning_ai_jobs").insert({
        planning_id: g.planning_id,
        project_id: g.project_id,
        status: "error",
        error: message,
        provider: cfg.provider,
        model: cfg.model,
        finished_at: new Date().toISOString(),
      });
    }
  }
  return started;
}

// ------------------------------------------------------------
// Fila
// ------------------------------------------------------------

async function processBlock(admin: SupabaseClient, cfg: PlanConfig, block: { job_id: string; idx: number; content: string; attempts: number }) {
  const { data: job } = await admin.from("planning_ai_jobs").select("planning_id, project_id, blocks_total").eq("id", block.job_id).maybeSingle();
  if (!job) return;
  try {
    const { ctx } = await loadContext(admin, job.planning_id, job.project_id);
    const reading = readReading(await askJson(cfg, blockPrompt(ctx, block.content, block.idx, job.blocks_total)));
    await admin
      .from("planning_ai_blocks")
      .update({ status: "done", result: reading, error: null, updated_at: new Date().toISOString() })
      .eq("job_id", block.job_id)
      .eq("idx", block.idx);
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    console.error("planning-ai block", block.job_id, block.idx, message);
    await admin
      .from("planning_ai_blocks")
      .update({ status: "error", error: message, updated_at: new Date().toISOString() })
      .eq("job_id", block.job_id)
      .eq("idx", block.idx);
    if (block.attempts >= 3) {
      await admin
        .from("planning_ai_jobs")
        .update({ status: "error", error: `A parte ${block.idx + 1} da reunião falhou 3 vezes: ${message}`, finished_at: new Date().toISOString() })
        .eq("id", block.job_id);
    }
  }
}

/** Todos os blocos prontos → junta, casa nomes e grava as sugestões. */
async function finishJob(admin: SupabaseClient, cfg: PlanConfig, jobId: string) {
  // Marca "juntando" só se ninguém pegou antes (evita gravar duas vezes).
  const { data: claimed } = await admin
    .from("planning_ai_jobs")
    .update({ status: "merging", updated_at: new Date().toISOString(), attempts: 1 })
    .eq("id", jobId)
    .eq("status", "queued")
    .select("id, planning_id, project_id")
    .maybeSingle();
  if (!claimed) return;
  try {
    const { data: blocks } = await admin.from("planning_ai_blocks").select("result").eq("job_id", jobId).order("idx");
    const readings = (blocks ?? []).map((b) => blockReading(b.result));
    const candidates = readings.flatMap((r) => r.atividades);
    const { planning, ctx, groupIds } = await loadContext(admin, claimed.planning_id, claimed.project_id);
    if (planning.status !== "preparing") throw new Error("O planning já foi finalizado: as sugestões não foram gravadas.");

    let merged: Activity[] = dedupeByTitle(candidates);
    // Uma parte só: o resumo dela já é o do projeto. Várias: a IA junta (ou, se falhar, junta simples).
    let notes = joinNotes(readings);
    const withNotes = readings.filter((r) => r.resumo || r.decisoes.length).length;
    if ((candidates.length > 1 || withNotes > 1) && candidates.length <= MAX_MERGE_CANDIDATES) {
      try {
        const out = readReading(await askJson(cfg, mergePrompt(ctx, candidates, readings)));
        if (out.atividades.length) merged = dedupeByTitle(out.atividades);
        if (withNotes > 1 && (out.resumo || out.decisoes.length)) notes = { resumo: out.resumo, decisoes: out.decisoes };
      } catch (e) {
        console.error("planning-ai merge (usando a junção simples)", e);
      }
    }

    // Não repete o que já está no planning (manual, confirmado, pendência ou de outro projeto).
    const taken = new Set(ctx.existingTitles.map(fold));
    const rows = merged
      .filter((a) => !taken.has(fold(a.titulo)))
      .map((a) => ({
        ...toDraft(a, ctx),
        planning_id: claimed.planning_id,
        kind: "new",
        source: "ai",
        review_status: "pending",
        ai_job_id: jobId,
      }));

    // Troca só as sugestões ainda não revisadas desta mesma parte da pauta.
    const others = groupIds.filter((id) => id !== jobId);
    let replaced = 0;
    if (others.length) {
      const { count } = await admin
        .from("planning_drafts")
        .delete({ count: "exact" })
        .eq("planning_id", claimed.planning_id)
        .eq("source", "ai")
        .eq("review_status", "pending")
        .in("ai_job_id", others);
      replaced = count ?? 0;
    }
    if (rows.length) {
      const { error } = await admin.from("planning_drafts").insert(rows);
      if (error) throw error;
    }
    await saveNotes(admin, claimed.planning_id, claimed.project_id, jobId, notes);
    await admin
      .from("planning_ai_jobs")
      .update({ status: "done", suggestions: rows.length, replaced, finished_at: new Date().toISOString(), error: null })
      .eq("id", jobId);
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    console.error("planning-ai finish", jobId, message);
    await admin.from("planning_ai_jobs").update({ status: "error", error: message, finished_at: new Date().toISOString() }).eq("id", jobId);
  }
}

/**
 * Resumo e decisões do projeto: grava só a parte da IA (ai_*). O que o Admin editou fica;
 * a tela mostra "A IA tem um resumo novo" quando a IA escreve depois da edição.
 * Sem a tabela (migration 20261220000000 ainda não aplicada) só registra no log.
 */
async function saveNotes(
  admin: SupabaseClient,
  planningId: string,
  projectId: string | null,
  jobId: string,
  notes: { resumo: string; decisoes: string[] }
) {
  const patch = { ai_summary: notes.resumo || null, ai_decisions: notes.decisoes, ai_job_id: jobId, ai_updated_at: new Date().toISOString() };
  let q = admin.from("planning_meeting_notes").select("id").eq("planning_id", planningId);
  q = projectId ? q.eq("project_id", projectId) : q.is("project_id", null);
  const { data: found, error } = await q.maybeSingle();
  if (error) {
    console.error("planning-ai notes", error.message);
    return;
  }
  const { error: wErr } = found
    ? await admin.from("planning_meeting_notes").update(patch).eq("id", found.id)
    : await admin.from("planning_meeting_notes").insert({ planning_id: planningId, project_id: projectId, ...patch });
  if (wErr) console.error("planning-ai notes", wErr.message);
}

async function runQueue(admin: SupabaseClient, cfg: PlanConfig) {
  const started = Date.now();
  const autoStarted = await autoStart(admin, cfg);
  let processed = 0;
  while (Date.now() - started < START_WINDOW_MS) {
    const { data, error } = await admin.rpc("claim_ai_block");
    if (error) throw error;
    const block = (data as { job_id: string; idx: number; content: string; attempts: number }[] | null)?.[0];
    if (!block) break;
    await processBlock(admin, cfg, block);
    processed++;
  }
  // Pedidos com todos os blocos prontos (ou "juntando" que travou) → finalizar.
  const { data: jobs } = await admin.from("planning_ai_jobs").select("id, status, updated_at").in("status", ["queued", "merging"]);
  for (const j of jobs ?? []) {
    if (Date.now() - started > START_WINDOW_MS) break;
    if (j.status === "merging") {
      if (Date.now() - new Date(j.updated_at).getTime() < 3 * 60_000) continue;
      await admin.from("planning_ai_jobs").update({ status: "queued" }).eq("id", j.id).eq("status", "merging");
    }
    const { data: blocks } = await admin.from("planning_ai_blocks").select("status").eq("job_id", j.id);
    if ((blocks ?? []).length && (blocks ?? []).every((b) => b.status === "done")) await finishJob(admin, cfg, j.id);
  }
  return { processed, started: autoStarted };
}

// ------------------------------------------------------------
// Entrada
// ------------------------------------------------------------

/** Pedido do gestor. O banco (manager_request_context), chamado como a pessoa, decide quem pode. */
async function splitRequest(admin: SupabaseClient, token: string, raw: unknown) {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text.length < 3) return json({ error: "Escreva o pedido." }, 400);
  if (text.length > MAX_REQUEST_CHARS) return json({ error: "Texto grande demais para uma leitura só." }, 400);
  const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data, error } = await caller.rpc("manager_request_context");
  if (error) return json({ error: error.message }, error.code === "42501" ? 403 : 400);
  const ctx = data as { projects: { id: string; name: string }[]; people: { id: string; name: string }[] };
  try {
    const { enabled, cfg, problem } = await loadConfig(admin);
    if (!enabled) return json({ error: "A IA está desligada. Peça ao Admin para ligar." }, 400);
    if (!cfg) return json({ error: problem }, 400);
    const prompt = requestPrompt({ projects: ctx.projects.map((p) => p.name), people: ctx.people.map((p) => p.name) }, text);
    const answer = await askJson(cfg, prompt, { system: REQUEST_SYSTEM_PROMPT, schema: REQUEST_SCHEMA });
    return json({ status: "ok", items: linkRequest(readRequest(answer), ctx) });
  } catch (e) {
    console.error("planning-ai split", e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 502);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  let body: { mode?: string; planning_id?: string; project_id?: string | null; text?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "JSON inválido no corpo da requisição." }, 400);
  }
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  if (body.mode === "cron") {
    const secret = req.headers.get("x-cron-secret");
    const { data: ok } = secret ? await admin.rpc("verify_planning_ai_cron_secret", { _secret: secret }) : { data: false };
    if (!ok) return json({ error: "Não autorizado." }, 401);
    try {
      const { enabled, cfg } = await loadConfig(admin);
      if (!enabled || !cfg) return json({ status: "skipped" });
      return json(await runQueue(admin, cfg));
    } catch (e) {
      console.error("planning-ai cron", e);
      return json({ error: e instanceof Error ? e.message : String(e) }, 500);
    }
  }

  if (!["start", "run", "test", "split"].includes(body.mode ?? "")) return json({ error: 'Use "mode": "cron", "start", "run", "test" ou "split".' }, 400);
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Não autorizado." }, 401);
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) return json({ error: "Não autorizado." }, 401);

  if (body.mode === "split") return await splitRequest(admin, token, body.text);

  const { data: isAdmin } = await admin.rpc("has_role", { _user_id: userData.user.id, _role: "admin" });
  if (!isAdmin) return json({ error: "Apenas administradores." }, 403);

  try {
    const { enabled, cfg, problem } = await loadConfig(admin);
    if (!cfg) return json({ error: problem }, 400);

    if (body.mode === "test") {
      // Uma pergunta mínima, com o mesmo formato de resposta das sugestões.
      await askJson(cfg, 'Teste de conexão: não há reunião. Responda exatamente {"atividades": [], "resumo": "", "decisoes": []}.');
      return json({ status: "ok", provider: cfg.provider, model: cfg.model });
    }

    if (!enabled) return json({ error: "A IA está desligada. Ligue em Configuração da IA." }, 400);

    if (body.mode === "start") {
      if (!body.planning_id) return json({ error: "Informe o planning." }, 400);
      const { data: p } = await admin.from("weekly_plannings").select("status").eq("id", body.planning_id).maybeSingle();
      if (!p || p.status !== "preparing") return json({ error: "Só dá para gerar atividades num planning em preparação." }, 400);
      // A leitura começa no próximo minuto (pg_cron), sem prender a tela.
      return json({ status: "ok", ...(await startJob(admin, cfg, body.planning_id, body.project_id ?? null, userData.user.id)) });
    }

    return json({ status: "ok", ...(await runQueue(admin, cfg)) });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, e instanceof UserError ? 400 : 502);
  }
});
