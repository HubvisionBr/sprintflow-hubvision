import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { EMAIL_LABEL, buildNotificationEmail, taskUrl } from "./format.ts";

/**
 * E-mail dos avisos do SprintFlow (sino).
 *
 * Esta função MONTA o e-mail (assunto, HTML e texto) e o entrega pronto a um webhook do
 * n8n, que envia pelo SMTP da HubVision (fluxo n8n/sprintflow-avisos-email.workflow.json).
 * Cada tentativa fica em public.email_send_log (template_name = sprintflow_notification).
 *
 * Modos (body JSON):
 *   { "mode": "cron" }   → pg_cron a cada minuto. Header x-cron-secret. Manda os avisos das
 *                          últimas 24 h ainda sem e-mail, se o e-mail estiver ligado.
 *   { "mode": "test" }   → Admin: manda um e-mail de exemplo para o próprio Admin (mesmo
 *                          com o e-mail desligado), para conferir se chega.
 *   { "mode": "status" } → Admin: configuração e os últimos envios.
 *
 * Por isso `verify_jwt = false` em supabase/config.toml: a autenticação é feita aqui dentro
 * (segredo do cron OU JWT de um Admin).
 */

const BATCH = 30;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type Settings = {
  email_enabled: boolean;
  app_url: string;
  webhook_url: string | null;
  webhook_secret: string | null;
};

type Mail = { subject: string; html: string; text: string };

/** Registra uma tentativa no histórico de e-mails (o cartão em Disparos lê daqui). */
async function logSend(admin: SupabaseClient, to: string, status: "sent" | "failed", error?: string) {
  await admin.from("email_send_log").insert({
    message_id: crypto.randomUUID(),
    template_name: EMAIL_LABEL,
    recipient_email: to,
    status,
    error_message: error ?? null,
  });
}

/** Entrega o e-mail ao n8n. Devolve null se deu certo, ou o motivo da falha. */
async function deliver(
  admin: SupabaseClient,
  settings: Settings,
  to: string,
  mail: Mail,
  meta: { notification_id: string | null; test: boolean }
): Promise<string | null> {
  if (!settings.webhook_url) return "webhook do n8n não configurado";

  let problem: string | null = null;
  try {
    const res = await fetch(settings.webhook_url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(settings.webhook_secret ? { "x-sprintflow-secret": settings.webhook_secret } : {}),
      },
      body: JSON.stringify({
        kind: EMAIL_LABEL,
        to,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        ...meta,
      }),
      // O n8n só responde depois de enviar (Respond: When Last Node Finishes).
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 300);
      problem = `n8n respondeu ${res.status}${detail ? `: ${detail}` : ""}`;
    }
  } catch (e) {
    problem = `não foi possível falar com o n8n: ${e instanceof Error ? e.message : String(e)}`;
  }

  await logSend(admin, to, problem ? "failed" : "sent", problem ?? undefined);
  return problem;
}

async function linkFor(admin: SupabaseClient, appUrl: string, itemId: string | null) {
  if (!itemId) return taskUrl(appUrl, null, null);
  const { data: item } = await admin
    .from("roadmap_items")
    .select("id, project_id, sprint_id")
    .eq("id", itemId)
    .maybeSingle();
  let projectType: string | null = null;
  if (item?.project_id && !item.sprint_id) {
    const { data: p } = await admin.from("projects").select("project_type").eq("id", item.project_id).maybeSingle();
    projectType = (p?.project_type as string | undefined) ?? null;
  }
  return taskUrl(appUrl, item ?? null, projectType);
}

const firstName = (p: { display_name?: string | null; email?: string | null } | null) =>
  p?.display_name?.trim() || p?.email?.split("@")[0] || null;

async function runCron(admin: SupabaseClient, settings: Settings) {
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();

  // Avisos antigos não viram e-mail (evita avalanche ao ligar).
  await admin
    .from("notifications")
    .update({ email_sent_at: new Date().toISOString(), email_status: "skipped", email_error: "aviso com mais de 24 h" })
    .is("email_sent_at", null)
    .lt("created_at", since);

  if (!settings.email_enabled) return { status: "disabled" };
  // Sem webhook, os avisos esperam (até 24 h) alguém configurar.
  if (!settings.webhook_url) return { status: "not_configured" };

  const { data: pending, error } = await admin
    .from("notifications")
    .select("id, user_id, title, body, roadmap_item_id")
    .is("email_sent_at", null)
    .gte("created_at", since)
    .order("created_at", { ascending: true })
    .limit(BATCH);
  if (error) throw error;

  let sent = 0;
  let skipped = 0;
  for (const n of pending ?? []) {
    // Reserva o aviso antes de enviar: duas execuções juntas não mandam em dobro.
    const { data: claimed } = await admin
      .from("notifications")
      .update({ email_sent_at: new Date().toISOString(), email_status: "queued" })
      .eq("id", n.id)
      .is("email_sent_at", null)
      .select("id");
    if (!claimed?.length) continue;

    const { data: profile } = await admin.from("profiles").select("*").eq("id", n.user_id).maybeSingle();
    let problem: string | null = null;
    if (!profile?.email) problem = "pessoa sem e-mail";
    else if (profile.is_active === false) problem = "conta desativada";
    else {
      const mail = buildNotificationEmail({
        title: n.title,
        body: n.body,
        link: await linkFor(admin, settings.app_url, n.roadmap_item_id),
        recipientName: firstName(profile),
      });
      problem = await deliver(admin, settings, profile.email, mail, { notification_id: n.id, test: false });
    }

    if (problem) {
      skipped++;
      await admin.from("notifications").update({ email_status: "skipped", email_error: problem }).eq("id", n.id);
    } else {
      sent++;
    }
  }
  return { status: "ok", sent, skipped };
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

  const { data: settingsRow, error: settingsErr } = await admin
    .from("notification_settings")
    .select("email_enabled, app_url, webhook_url, webhook_secret")
    .maybeSingle();
  if (settingsErr || !settingsRow) {
    return json({ error: "Configuração do e-mail dos avisos não encontrada (falta alguma migration?)." }, 500);
  }
  const settings = settingsRow as Settings;

  // --- pg_cron ---
  if (body.mode === "cron") {
    const secret = req.headers.get("x-cron-secret");
    const { data: ok } = secret
      ? await admin.rpc("verify_notifications_email_cron_secret", { _secret: secret })
      : { data: false };
    if (!ok) return json({ error: "Não autorizado." }, 401);
    try {
      return json(await runCron(admin, settings));
    } catch (e) {
      console.error("notifications-email cron", e);
      return json({ error: e instanceof Error ? e.message : String(e) }, 500);
    }
  }

  // --- tela Métricas › Disparos (Admin) ---
  if (body.mode !== "test" && body.mode !== "status") {
    return json({ error: 'Use "mode": "cron", "test" ou "status".' }, 400);
  }
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Não autorizado." }, 401);
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) return json({ error: "Não autorizado." }, 401);
  const { data: isAdmin } = await admin.rpc("has_role", { _user_id: userData.user.id, _role: "admin" });
  if (!isAdmin) return json({ error: "Apenas administradores." }, 403);

  if (body.mode === "status") {
    const { data: log } = await admin
      .from("email_send_log")
      .select("recipient_email, status, error_message, created_at")
      .eq("template_name", EMAIL_LABEL)
      .order("created_at", { ascending: false })
      .limit(15);
    return json({ log: log ?? [] });
  }

  // mode === "test"
  if (!settings.webhook_url) return json({ error: "Configure o webhook do n8n antes de testar." }, 400);
  const email = userData.user.email;
  if (!email) return json({ error: "Sua conta não tem e-mail." }, 400);
  const { data: profile } = await admin.from("profiles").select("*").eq("id", userData.user.id).maybeSingle();
  const mail = buildNotificationEmail({
    title: "Teste: Ana depende de você em \"Integração de pagamento\"",
    body: "Este é um e-mail de teste do SprintFlow. Se ele chegou, o e-mail dos avisos está funcionando.",
    link: `${settings.app_url.replace(/\/+$/, "")}/minhas-tarefas`,
    recipientName: firstName(profile),
  });
  const problem = await deliver(admin, settings, email, mail, { notification_id: null, test: true });
  if (problem) return json({ error: `O e-mail de teste não saiu: ${problem}.` }, 502);
  return json({ status: "sent", to: email });
});
