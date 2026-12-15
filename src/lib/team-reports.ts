import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { local, normalizeWhatsapp } from "../../supabase/functions/team-reports/format";

export type ReportType = "daily" | "weekly" | "custom";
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

export const reportMeta: Record<ReportType, { title: string; channel: string; description: string }> = {
  daily: {
    title: "Resumo diário",
    channel: "WhatsApp privado",
    description:
      "Para os gestores, no privado de cada um: o que cada pessoa concluiu hoje, das 06h às 18h, com as horas, e o que está em andamento, impedido, atrasado ou com o QA. No dia seguinte a conta recomeça do zero.",
  },
  weekly: {
    title: "Relatório semanal",
    channel: "WhatsApp · grupo",
    description:
      "PDF do Time Inovação para o grupo geral: todo projeto com entrega na semana, quanto avançou e quanto falta. A semana vai de um envio ao outro (sexta 18h a sexta 18h). Quem não andou não aparece.",
  },
  custom: {
    title: "Mensagem personalizada",
    channel: "WhatsApp · grupo",
    description:
      "Um texto que você escreve aqui e sai sozinho para o grupo escolhido, nos dias e horário marcados (ex.: toda sexta).",
  },
};

/** Ordem dos cartões na tela Métricas. */
export const reportOrder: ReportType[] = ["daily", "weekly", "custom"];

export const weekdayShort = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Textos do PDF semanal: uma frase por projeto e o complemento, só para a semana indicada. */
export type WeeklyTexts = {
  week: string;
  label: string;
  highlights: string;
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

export const RUNS_PAGE_SIZE = 10;

/** Uma página do histórico, do mais novo para o mais antigo, com o total para a paginação. */
export async function fetchReportRunsPage(page: number, type: ReportType | "all", pageSize = RUNS_PAGE_SIZE) {
  const from = page * pageSize;
  let query = supabase
    .from("report_runs")
    .select(RUN_LIST_COLUMNS, { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, from + pageSize - 1);
  if (type !== "all") query = query.eq("report_type", type);
  const { data, error, count } = await query;
  if (error) throw error;
  return { rows: (data ?? []) as ReportRunSummary[], total: count ?? 0 };
}

/** O último envio de cada relatório (o rodapé de cada cartão). Uma linha por tipo. */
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
// Agenda e pendências (resumo do topo da aba Disparos)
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
  if (s.report_type === "custom" && !s.message_text?.trim()) return "Falta escrever a mensagem";
  return null;
}
