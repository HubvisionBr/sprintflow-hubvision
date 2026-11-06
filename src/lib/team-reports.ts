import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { normalizeWhatsapp } from "../../supabase/functions/team-reports/format";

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

export const reportMeta: Record<ReportType, { title: string; channel: string; description: string }> = {
  daily: {
    title: "Resumo diário",
    channel: "WhatsApp privado",
    description:
      "Para os gestores, no privado de cada um: o que cada pessoa concluiu, o que está em andamento e o que está atrasado.",
  },
  weekly: {
    title: "Relatório semanal",
    channel: "WhatsApp · grupo",
    description:
      "PDF de acompanhamento do Time Inovação: progresso (%) de cada projeto marcado abaixo e a variação da semana, para o grupo geral.",
  },
};

export const weekdayShort = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Chama a edge function e traz a mensagem de erro dela (não só "non-2xx status code"). */
export async function invokeTeamReports<T>(body: { mode: "preview" | "send"; type: ReportType }): Promise<T> {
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
