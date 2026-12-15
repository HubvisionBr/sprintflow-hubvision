import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";

export type OwnerRecipient = { name: string; email: string };

export type OwnerReportSettings = Tables<"project_owner_report_settings">;

export type OwnerReportConfig = { enabled: boolean; recipients: OwnerRecipient[] };

export type OwnerReportPreview = {
  subject: string;
  html: string;
  text: string;
  empty: boolean;
  period_label: string;
  recipients: string[];
  warning: string | null;
};

export type OwnerReportTestResult = { status: "sent" | "failed"; to?: string; error?: string };

export type OwnerReportRun = {
  id: string;
  created_at: string;
  project_id: string;
  project_name: string;
  trigger: string;
  status: string;
  error: string | null;
  recipients: string[];
  subject: string | null;
  period_label: string | null;
};

export const MAX_OWNER_RECIPIENTS = 10;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(email: string) {
  return EMAIL_RE.test(email);
}

/**
 * Limpa a lista de donos: tira espaços, ignora linhas totalmente vazias, exige e-mail válido,
 * tira repetidos (pelo e-mail, sem diferenciar maiúsculas) e limita a 10. O nome é opcional.
 */
export function validateRecipients(list: OwnerRecipient[]): {
  valid: OwnerRecipient[];
  error: string | null;
} {
  const valid: OwnerRecipient[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const name = (item.name ?? "").trim();
    const email = (item.email ?? "").trim();
    if (!name && !email) continue;
    if (!email) return { valid: [], error: `Informe o e-mail de ${name}.` };
    if (!isValidEmail(email)) return { valid: [], error: `E-mail inválido: ${email}` };
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    valid.push({ name, email });
  }
  if (valid.length > MAX_OWNER_RECIPIENTS) {
    return { valid: [], error: `No máximo ${MAX_OWNER_RECIPIENTS} e-mails por projeto.` };
  }
  return { valid, error: null };
}

export function parseRecipients(value: Json | null | undefined): OwnerRecipient[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v) => {
    if (!v || typeof v !== "object" || Array.isArray(v)) return [];
    const email = typeof v.email === "string" ? v.email : "";
    const name = typeof v.name === "string" ? v.name : "";
    return email ? [{ name, email }] : [];
  });
}

export async function fetchOwnerReportConfig(projectId: string): Promise<OwnerReportConfig> {
  const { data, error } = await supabase
    .from("project_owner_reports")
    .select("enabled, recipients")
    .eq("project_id", projectId)
    .maybeSingle();
  if (error) throw error;
  return { enabled: data?.enabled ?? false, recipients: parseRecipients(data?.recipients) };
}

export async function saveOwnerReportConfig(projectId: string, config: OwnerReportConfig) {
  const { error } = await supabase.from("project_owner_reports").upsert(
    {
      project_id: projectId,
      enabled: config.enabled,
      recipients: config.recipients as unknown as Json,
    },
    { onConflict: "project_id" }
  );
  if (error) throw error;
}

export async function fetchOwnerReportSettings(): Promise<OwnerReportSettings | null> {
  const { data, error } = await supabase.from("project_owner_report_settings").select("*").maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateOwnerReportSettings(
  values: Partial<Pick<OwnerReportSettings, "enabled" | "send_hour" | "weekdays">>
) {
  const { error } = await supabase.from("project_owner_report_settings").update(values).eq("id", true);
  if (error) throw error;
}

export type EnabledOwnerProject = { project_id: string; project_name: string; recipients: number };

/** Projetos com o resumo ligado e quantos donos cada um tem. */
export async function fetchEnabledOwnerProjects(): Promise<EnabledOwnerProject[]> {
  const { data, error } = await supabase
    .from("project_owner_reports")
    .select("project_id, recipients")
    .eq("enabled", true);
  if (error) throw error;
  const rows = data ?? [];
  if (!rows.length) return [];
  const { data: projects, error: pErr } = await supabase
    .from("projects")
    .select("id, name")
    .in(
      "id",
      rows.map((r) => r.project_id)
    );
  if (pErr) throw pErr;
  const names = new Map((projects ?? []).map((p) => [p.id, p.name]));
  return rows
    .map((r) => ({
      project_id: r.project_id,
      project_name: names.get(r.project_id) ?? "Projeto",
      recipients: parseRecipients(r.recipients).length,
    }))
    .sort((a, b) => a.project_name.localeCompare(b.project_name, "pt-BR"));
}

const RUN_COLUMNS = "id, created_at, project_id, trigger, status, error, recipients, subject, period_label";

export async function fetchOwnerReportRuns(limit = 20): Promise<OwnerReportRun[]> {
  const { data, error } = await supabase
    .from("project_owner_report_runs")
    .select(RUN_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  const rows = data ?? [];
  const ids = [...new Set(rows.map((r) => r.project_id))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: projects, error: pErr } = await supabase.from("projects").select("id, name").in("id", ids);
    if (pErr) throw pErr;
    for (const p of projects ?? []) names.set(p.id, p.name);
  }
  return rows.map((r) => ({ ...r, project_name: names.get(r.project_id) ?? "Projeto" }));
}

export async function fetchOwnerReportRunContent(id: string) {
  const { data, error } = await supabase
    .from("project_owner_report_runs")
    .select("content_text, content_html")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data;
}

/** Chama a edge function e traz a mensagem de erro dela (não só "non-2xx status code"). */
async function invokeOwnerReports<T>(body: { mode: "preview" | "test"; project_id: string }): Promise<T> {
  const { data, error } = await supabase.functions.invoke("project-owner-reports", { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = await error.context.json().catch(() => null);
      throw new Error(payload?.error ?? "Não foi possível gerar o resumo.");
    }
    throw error;
  }
  return data as T;
}

export const previewOwnerReport = (projectId: string) =>
  invokeOwnerReports<OwnerReportPreview>({ mode: "preview", project_id: projectId });

export const sendOwnerReportTest = (projectId: string) =>
  invokeOwnerReports<OwnerReportTestResult>({ mode: "test", project_id: projectId });
