import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { local, normalizeWhatsapp } from "../../supabase/functions/team-reports/format";

/** O banco ainda aceita "custom" (mensagem personalizada), que saiu da tela. */
export type ReportType = "daily" | "weekly";
export type ReportSettings = Tables<"report_settings">;
export type ReportRun = Tables<"report_runs">;

export type ReportPreview = {
  report_type: ReportType;
  channel: "whatsapp";
  period: { key: string; start: string; end: string; label: string };
  subject: string;
  text: string;
  html: string | null;
  /** Semanal: o PDF que vai para o grupo, com a legenda. */
  document: ReportDocument | null;
  metrics: Record<string, unknown>;
  warning?: string | null;
};

export type ReportDocument = { file_name: string; mimetype: string; base64: string; caption: string };

export const reportMeta: Record<ReportType, { title: string; description: string }> = {
  daily: {
    title: "Resumo diário",
    description: "Tudo o que cada pessoa concluiu no dia, com o título, e o que está em andamento, impedido ou atrasado.",
  },
  weekly: {
    title: "Relatório semanal",
    description: "PDF para o grupo geral com os projetos que tiveram entrega na semana.",
  },
};

/** Ordem na tela Disparos. */
export const reportOrder: ReportType[] = ["daily", "weekly"];

export const weekdayShort = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Textos do PDF semanal: uma frase por projeto e as demandas principais, só para a semana indicada. */
export type WeeklyTexts = {
  week: string;
  label: string;
  highlights: string;
  /** Quando a IA preparou o rascunho automático da semana. */
  ai_at?: string | null;
  /** Só uma parte dos textos da IA veio: o motivo. */
  warning?: string | null;
  projects: { id: string; name: string; deliveries: number; phrase: string }[];
};

/** Chama a edge function e traz a mensagem de erro dela (não só "non-2xx status code"). */
export async function invokeTeamReports<T>(
  body: { mode: "preview" | "send"; type: ReportType } | { mode: "weekly_content" | "weekly_phrases" }
): Promise<T> {
  const { data, error } = await supabase.functions.invoke("team-reports", { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = await error.context.json().catch(() => null);
      throw new Error(payload?.error ?? "Não foi possível gerar o relatório.");
    }
    throw error;
  }
  return data as T;
}

/**
 * Números de WhatsApp, um por linha (ou separados por vírgula / ponto e vírgula).
 * Aceita "(11) 99999-0000", "+55 11 99999-0000" ou um JID; devolve só dígitos com DDI.
 */
export function parseWhatsappNumbers(input: string) {
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const raw of input.split(/[\n,;]+/).map((v) => v.trim()).filter(Boolean)) {
    const n = normalizeWhatsapp(raw);
    if (n) {
      if (!valid.includes(n)) valid.push(n);
    } else invalid.push(raw);
  }
  return { valid, invalid };
}

/** 5511999990000 → +55 (11) 99999-0000, para mostrar na tela. */
export function formatWhatsapp(n: string) {
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(n);
  return m ? `+55 (${m[1]}) ${m[2]}-${m[3]}` : n;
}

// ------------------------------------------------------------
// Histórico de envios
// ------------------------------------------------------------

/** O que a lista precisa. O conteúdo (texto/HTML) é pesado e só vem ao abrir um envio. */
const RUN_LIST_COLUMNS = "id, created_at, report_type, trigger, status, error, recipients, subject";

export type ReportRunSummary = Pick<
  ReportRun,
  "id" | "created_at" | "report_type" | "trigger" | "status" | "error" | "recipients" | "subject"
>;

/** Os envios mais novos, do mais novo para o mais antigo. */
export async function fetchReportRuns(limit: number, type: ReportType | "all") {
  let query = supabase
    .from("report_runs")
    .select(RUN_LIST_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (type !== "all") query = query.eq("report_type", type);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as ReportRunSummary[];
}

/** O último envio de cada relatório (para avisar na lista se falhou). Uma linha por tipo. */
export async function fetchLastRuns() {
  const results = await Promise.all(
    reportOrder.map((type) =>
      supabase
        .from("report_runs")
        .select(RUN_LIST_COLUMNS)
        .eq("report_type", type)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
    )
  );
  const map = new Map<string, ReportRunSummary>();
  for (const { data, error } of results) {
    if (error) throw error;
    if (data) map.set(data.report_type, data as ReportRunSummary);
  }
  return map;
}

/** O conteúdo exato que foi para o n8n, só quando alguém abre o envio. */
export async function fetchReportRunContent(id: string) {
  const { data, error } = await supabase
    .from("report_runs")
    .select("content_text, content_html")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data;
}

// ------------------------------------------------------------
// Agenda e pendências (lista da tela Disparos)
// ------------------------------------------------------------

/**
 * Próximo envio automático, no fuso de Brasília: "hoje às 17h", "amanhã às 08h" ou
 * "sex, 28/11 às 17h". O cron roda no começo de cada hora, então a hora atual já passou.
 */
export function nextSendLabel(weekdays: number[], hour: number, now = new Date()): string | null {
  if (!weekdays.length) return null;
  const p = local(now);
  const hh = `${String(hour).padStart(2, "0")}h`;
  for (let k = 0; k <= 7; k++) {
    if (!weekdays.includes((p.weekday + k) % 7)) continue;
    if (k === 0 && p.hour >= hour) continue;
    if (k === 0) return `hoje às ${hh}`;
    if (k === 1) return `amanhã às ${hh}`;
    const d = local(new Date(now.getTime() + k * 86400_000));
    const dm = `${String(d.d).padStart(2, "0")}/${String(d.m + 1).padStart(2, "0")}`;
    return `${weekdayShort[d.weekday].toLowerCase()}, ${dm} às ${hh}`;
  }
  return null;
}

/** O que falta para o disparo sair (o mesmo que a edge function confere). */
export function configProblem(s: ReportSettings): string | null {
  if (!s.webhook_url) return "Falta o webhook do n8n";
  if (s.report_type === "daily" ? !s.recipients.length : !s.whatsapp_target) {
    return s.report_type === "daily" ? "Falta o WhatsApp dos gestores" : "Falta o grupo do WhatsApp";
  }
  return null;
}
