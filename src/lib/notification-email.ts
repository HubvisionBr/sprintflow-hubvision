import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

/** E-mail dos avisos do sino: o SprintFlow monta e o n8n envia. */
export type NotificationSettings = Tables<"notification_settings">;
export type NoticeLogRow = { recipient_email: string; status: string; error_message: string | null; created_at: string };

export async function fetchNotificationSettings(): Promise<NotificationSettings | null> {
  const { data, error } = await supabase.from("notification_settings").select("*").maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateNotificationSettings(
  values: Partial<Pick<NotificationSettings, "email_enabled" | "webhook_url" | "webhook_secret">>
) {
  const { error } = await supabase.from("notification_settings").update(values).eq("id", true);
  if (error) throw error;
}

async function invokeNotificationsEmail<T>(mode: "test" | "status"): Promise<T> {
  const { data, error } = await supabase.functions.invoke("notifications-email", { body: { mode } });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = await error.context.json().catch(() => null);
      throw new Error(payload?.error ?? "Não foi possível falar com o serviço de e-mail.");
    }
    throw error;
  }
  return data as T;
}

/** Os últimos envios vêm da edge function: a tabela só o servidor lê. */
export const fetchNoticeLog = async () => (await invokeNotificationsEmail<{ log: NoticeLogRow[] }>("status")).log ?? [];

export const sendNoticeTest = () => invokeNotificationsEmail<{ to: string }>("test");
