import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import type { PlanningDraft } from "@/lib/planning";
import { friendlyAiError } from "@/lib/ai-errors";

/** Pedido para a IA sugerir as atividades a partir da transcrição. */
export type AiJob = Tables<"planning_ai_jobs">;
export type PlanProvider = "same" | "openai" | "google" | "anthropic" | "openai_compatible";

/** Fornecedores para "Montar as atividades" (o primeiro modelo é o sugerido). */
export const PLAN_PROVIDERS: { value: PlanProvider; label: string; models: { id: string; hint: string }[] }[] = [
  { value: "same", label: "O mesmo da transcrição", models: [] },
  {
    value: "openai",
    label: "OpenAI",
    models: [
      { id: "gpt-4.1-mini", hint: "rápido e barato (recomendado)" },
      { id: "gpt-4.1", hint: "mais caprichado" },
    ],
  },
  {
    value: "google",
    label: "Google (Gemini)",
    models: [
      { id: "gemini-3.5-flash-lite", hint: "rápido e barato (recomendado)" },
      { id: "gemini-3.5-flash", hint: "mais caprichado, mais lento" },
    ],
  },
  {
    value: "anthropic",
    label: "Claude (Anthropic)",
    models: [
      { id: "claude-opus-5-5", hint: "o mais capaz (recomendado)" },
      { id: "claude-sonnet-5-5", hint: "mais barato" },
      { id: "claude-haiku-5-5", hint: "o mais barato" },
    ],
  },
  { value: "openai_compatible", label: "Compatível com OpenAI", models: [] },
];

/** Modelo usado quando o campo fica vazio. */
export const DEFAULT_PLAN_MODEL: Record<Exclude<PlanProvider, "same">, string> = {
  openai: "gpt-4.1-mini",
  google: "gemini-3.5-flash-lite",
  anthropic: "claude-opus-5-5",
  openai_compatible: "",
};

type PlanningAiReply = { status: string; job_id?: string; blocks?: number; processed?: number; provider?: string; model?: string };

export async function saveAiPlanKey(key: string) {
  const { data, error } = await supabase.rpc("set_ai_plan_key", { _key: key });
  if (error) throw error;
  return (data as string | null) ?? null;
}

export async function callPlanningAi<T = PlanningAiReply>(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("planning-ai", { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const payload = ctx && typeof ctx.json === "function" ? await ctx.json().catch(() => null) : null;
    throw new Error(friendlyAiError(payload?.error ?? error.message));
  }
  return data as T;
}

/** A IA lê de novo um projeto da pauta (null = Assuntos gerais). */
export const startAiSuggestions = (planningId: string, projectId: string | null) =>
  callPlanningAi({ mode: "start", planning_id: planningId, project_id: projectId });
export const continueAiSuggestions = () => callPlanningAi({ mode: "run" });
/** Confere se a IA que monta as atividades responde (pergunta mínima). */
export const testPlanAi = () => callPlanningAi({ mode: "test" });

/** Pedidos da IA do planning (todos os projetos), do mais novo para o mais antigo. */
export async function fetchAiJobs(planningId: string) {
  const { data, error } = await supabase
    .from("planning_ai_jobs")
    .select("*")
    .eq("planning_id", planningId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as AiJob[];
}

export async function fetchAiBlocksDone(jobId: string) {
  const { data, error } = await supabase.from("planning_ai_blocks").select("idx, status").eq("job_id", jobId);
  if (error) throw error;
  return (data ?? []).filter((b) => b.status === "done").length;
}

/** Sugestão da IA ainda não revisada? */
export const isPendingAi = (d: Pick<PlanningDraft, "source" | "review_status">) => d.source === "ai" && d.review_status === "pending";

/** Confirma uma ou várias sugestões. */
export async function confirmSuggestions(ids: string[]) {
  if (!ids.length) return;
  const { error } = await supabase.from("planning_drafts").update({ review_status: "confirmed" }).in("id", ids);
  if (error) throw error;
}
