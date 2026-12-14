import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  OWNER_EMAIL_KIND,
  buildOwnerReportEmail,
  classifyOwnerItems,
  dailyPeriod,
  type OwnerItem,
  type OwnerStatusEvent,
} from "./format.ts";
import { fetchAllPages, fmtRange, isoDay, local, pickWindowSprint, type ProgressSprint } from "../team-reports/format.ts";

/**
 * Resumo diário por e-mail para os donos de cada projeto.
 *
 * O Admin liga o resumo por projeto e cadastra os donos (nome + e-mail) em
 * public.project_owner_reports. No horário configurado (public.project_owner_report_settings,
 * padrão 8h de Brasília, seg a sex) cada projeto ligado COM movimento no período recebe um
 * e-mail por dono; sem movimento, nada é enviado (fica "skipped" no histórico). O período
 * são os dias inteiros desde o último dia de envio (dailyPeriod: segunda cobre sex a dom).
 *
 * O e-mail é entregue pronto ao mesmo webhook do n8n do e-mail dos avisos
 * (public.notification_settings) e cada tentativa vai para public.email_send_log.
 *
 * Modos (body JSON):
 *   { "mode": "cron" }                         → pg_cron de hora em hora. Header x-cron-secret.
 *   { "mode": "preview", "project_id": "..." } → Admin: monta e devolve, sem enviar.
 *   { "mode": "test",    "project_id": "..." } → Admin: envia ao próprio Admin (mesmo vazio).
 *
 * `verify_jwt = false` em supabase/config.toml: a autenticação é feita aqui dentro.
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type Recipient = { name: string | null; email: string };
type Webhook = { webhook_url: string | null; webhook_secret: string | null };

const ID_CHUNK = 200;
const chunks = <T>(list: T[], size = ID_CHUNK) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Destinatários válidos do jsonb [{name,email}], sem repetir e-mail. */
function parseRecipients(raw: unknown): Recipient[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Recipient[] = [];
  for (const r of raw) {
    const email = typeof r?.email === "string" ? r.email.trim() : "";
    if (!EMAIL_RE.test(email) || seen.has(email.toLowerCase())) continue;
    seen.add(email.toLowerCase());
    const name = typeof r?.name === "string" && r.name.trim() ? r.name.trim() : null;
    out.push({ name, email });
  }
  return out;
}

// ------------------------------------------------------------
// Dados do projeto
// ------------------------------------------------------------

async function buildProjectMail(
  admin: SupabaseClient,
  project: { id: string; name: string },
  period: { start: Date; end: Date },
  now: Date,
) {
  const items = await fetchAllPages<OwnerItem>((from, to) =>
    admin
      .from("roadmap_items")
      .select("id, title, status, kind, sprint_id, project_id")
      .eq("project_id", project.id)
      .order("id", { ascending: true })
      .range(from, to)
  );
  const ids = items.map((i) => i.id);

  const events: OwnerStatusEvent[] = [];
  for (const part of chunks(ids)) {
    const rows = await fetchAllPages<{ roadmap_item_id: string; created_at: string; from_value: string | null; to_value: string | null }>(
      (from, to) =>
        admin
          .from("roadmap_item_activity")
          .select("roadmap_item_id, created_at, from_value, to_value")
          .in("action", ["created", "status_change"])
          .in("roadmap_item_id", part)
          .gte("created_at", period.start.toISOString())
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to)
    );
    for (const r of rows) events.push({ item_id: r.roadmap_item_id, at: r.created_at, from: r.from_value, to: r.to_value });
  }

  // Sprint atual: a do projeto que cobre hoje (prefere a ativa).
  type SprintRow = { sprints: (ProgressSprint & { status: string }) | (ProgressSprint & { status: string })[] | null };
  const sprintRows = await fetchAllPages<SprintRow>((from, to) =>
    admin
      .from("sprint_projects")
      .select("sprints!inner(id, start_date, end_date, status, finished_at)")
      .eq("project_id", project.id)
      .order("sprint_id", { ascending: true })
      .range(from, to) as unknown as PromiseLike<{ data: SprintRow[] | null; error: unknown }>
  );
  const sprints = sprintRows.flatMap((r) => (Array.isArray(r.sprints) ? r.sprints : r.sprints ? [r.sprints] : []));
  const today = isoDay(now);
  const covering = sprints.filter((s) => s.start_date.slice(0, 10) <= today && today <= s.end_date.slice(0, 10));
  const active = covering.filter((s) => s.status === "active");
  const sprint = pickWindowSprint(active.length ? active : covering, { startDay: today, endDay: today });

  // Impedimentos abertos (se a tabela não existir, segue sem o motivo).
  const impediments = new Map<string, string>();
  const blockedIds = items.filter((i) => i.status === "blocked").map((i) => i.id);
  try {
    for (const part of chunks(blockedIds)) {
      const imps = await fetchAllPages<{ roadmap_item_id: string; category: string }>((from, to) =>
        admin
          .from("task_impediments")
          .select("roadmap_item_id, category, created_at")
          .is("resolved_at", null)
          .in("roadmap_item_id", part)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to)
      );
      for (const i of imps) impediments.set(i.roadmap_item_id, i.category);
    }
  } catch {
    // sem impedimentos: só não mostra o motivo
  }

  const sections = classifyOwnerItems({ items, events, period, currentSprintId: sprint?.id ?? null, impediments });
  return sections;
}

// ------------------------------------------------------------
// Entrega
// ------------------------------------------------------------

async function logSend(admin: SupabaseClient, to: string, status: "sent" | "failed", error?: string) {
  await admin.from("email_send_log").insert({
    message_id: crypto.randomUUID(),
    template_name: OWNER_EMAIL_KIND,
    recipient_email: to,
    status,
    error_message: error ?? null,
  });
}

/** Entrega um e-mail ao n8n. Devolve null se deu certo, ou o motivo da falha. */
async function deliver(
  admin: SupabaseClient,
  hook: Webhook,
  to: string,
  mail: { subject: string; html: string; text: string },
  meta: { project_id: string; test: boolean },
): Promise<string | null> {
  if (!hook.webhook_url) {
    await logSend(admin, to, "failed", "webhook do n8n não configurado");
    return "webhook do n8n não configurado";
  }
  let problem: string | null = null;
  try {
    const res = await fetch(hook.webhook_url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(hook.webhook_secret ? { "x-sprintflow-secret": hook.webhook_secret } : {}),
      },
      body: JSON.stringify({ kind: OWNER_EMAIL_KIND, to, subject: mail.subject, html: mail.html, text: mail.text, ...meta }),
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

const periodKey = (now: Date) => `owner:${isoDay(now)}`;

// ------------------------------------------------------------
// Handler
// ------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  let body: { mode?: string; project_id?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "JSON inválido no corpo da requisição." }, 400);
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const now = new Date();

  const { data: hookRow } = await admin.from("notification_settings").select("webhook_url, webhook_secret").maybeSingle();
  const hook: Webhook = { webhook_url: hookRow?.webhook_url ?? null, webhook_secret: hookRow?.webhook_secret ?? null };

  // --- pg_cron ---
  if (body.mode === "cron") {
    const secret = req.headers.get("x-cron-secret");
    const { data: ok } = secret ? await admin.rpc("verify_team_reports_cron_secret", { _secret: secret }) : { data: false };
    if (!ok) return json({ error: "Não autorizado." }, 401);

    const { data: settings, error: settingsErr } = await admin
      .from("project_owner_report_settings")
      .select("enabled, send_hour, weekdays")
      .maybeSingle();
    if (settingsErr || !settings) return json({ error: "Configuração do resumo dos donos não encontrada." }, 500);

    const p = local(now);
    if (!settings.enabled || settings.send_hour !== p.hour || !(settings.weekdays as number[]).includes(p.weekday)) {
      return json({ ran_at: now.toISOString(), status: "not_due" });
    }

    const period = dailyPeriod(now, settings.weekdays as number[]);
    const key = periodKey(now);
    const label = fmtRange(period.start, period.end);

    const { data: configs, error: cfgErr } = await admin
      .from("project_owner_reports")
      .select("project_id, recipients, projects(id, name)")
      .eq("enabled", true);
    if (cfgErr) return json({ error: "Erro ao ler os projetos ligados." }, 500);

    const results: Record<string, unknown>[] = [];
    for (const cfg of configs ?? []) {
      const proj = (Array.isArray(cfg.projects) ? cfg.projects[0] : cfg.projects) as { id: string; name: string } | null;
      const recipients = parseRecipients(cfg.recipients);
      if (!proj || !recipients.length) continue;
      try {
        const sections = await buildProjectMail(admin, proj, period, now);
        const base = {
          project_id: proj.id,
          period_key: key,
          period_label: label,
          trigger: "cron",
          recipients: recipients.map((r) => r.email),
        };
        if (!sections.hasMovement) {
          const { error } = await admin
            .from("project_owner_report_runs")
            .insert({ ...base, status: "skipped", error: "Sem movimento no período" });
          results.push({ project: proj.name, status: error ? "already_done" : "skipped" });
          continue;
        }
        const first = buildOwnerReportEmail({ projectName: proj.name, period, recipientName: recipients[0].name, sections });
        // Reserva primeiro: o índice único (projeto + dia) impede envio em dobro.
        const { data: run, error: claimErr } = await admin
          .from("project_owner_report_runs")
          .insert({ ...base, status: "sending", subject: first.subject, content_text: first.text, content_html: first.html })
          .select("id")
          .single();
        if (claimErr || !run) {
          results.push({ project: proj.name, status: "already_done" });
          continue;
        }
        const problems: string[] = [];
        for (const r of recipients) {
          const mail = buildOwnerReportEmail({ projectName: proj.name, period, recipientName: r.name, sections });
          const problem = await deliver(admin, hook, r.email, mail, { project_id: proj.id, test: false });
          if (problem) problems.push(`${r.email}: ${problem}`);
        }
        const error = problems.length ? problems.join("; ").slice(0, 1000) : null;
        await admin.from("project_owner_report_runs").update({ status: error ? "failed" : "sent", error }).eq("id", run.id);
        results.push({ project: proj.name, status: error ? "failed" : "sent", error });
      } catch (e) {
        console.error("project-owner-reports cron", proj.name, e);
        results.push({ project: proj.name, status: "error", error: e instanceof Error ? e.message : String(e) });
      }
    }
    return json({ ran_at: now.toISOString(), period: label, results });
  }

  // --- Admin: preview / test ---
  if (body.mode !== "preview" && body.mode !== "test") {
    return json({ error: 'Use "mode": "cron", "preview" ou "test".' }, 400);
  }
  if (!body.project_id) return json({ error: "Informe project_id." }, 400);

  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Não autorizado." }, 401);
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) return json({ error: "Não autorizado." }, 401);
  const { data: isAdmin } = await admin.rpc("has_role", { _user_id: userData.user.id, _role: "admin" });
  if (!isAdmin) return json({ error: "Apenas administradores." }, 403);

  try {
    const { data: project } = await admin.from("projects").select("id, name").eq("id", body.project_id).maybeSingle();
    if (!project) return json({ error: "Projeto não encontrado." }, 404);

    const { data: cfg } = await admin
      .from("project_owner_reports")
      .select("recipients")
      .eq("project_id", project.id)
      .maybeSingle();
    const recipients = parseRecipients(cfg?.recipients);

    const { data: settings } = await admin.from("project_owner_report_settings").select("weekdays").maybeSingle();
    const period = dailyPeriod(now, (settings?.weekdays as number[] | undefined) ?? [1, 2, 3, 4, 5]);
    const label = fmtRange(period.start, period.end);
    const sections = await buildProjectMail(admin, project, period, now);

    if (body.mode === "preview") {
      const mail = buildOwnerReportEmail({
        projectName: project.name,
        period,
        recipientName: recipients[0]?.name ?? null,
        sections,
      });
      return json({
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        empty: mail.empty,
        period_label: label,
        recipients: recipients.map((r) => r.email),
        warning: !recipients.length
          ? "Cadastre pelo menos um destinatário."
          : mail.empty
            ? "Sem movimento no período: o envio automático seria pulado."
            : !hook.webhook_url
              ? "Configure o webhook do n8n em Disparos antes de enviar."
              : null,
      });
    }

    // mode === "test"
    if (!hook.webhook_url) return json({ error: "Configure o webhook do n8n antes de testar." }, 400);
    const { data: profile } = await admin.from("profiles").select("*").eq("id", userData.user.id).maybeSingle();
    const to = (profile?.email as string | undefined) || userData.user.email;
    if (!to) return json({ error: "Sua conta não tem e-mail." }, 400);
    const name = (profile?.display_name as string | undefined)?.trim() || to.split("@")[0];
    const mail = buildOwnerReportEmail({ projectName: project.name, period, recipientName: name, sections });
    const problem = await deliver(admin, hook, to, mail, { project_id: project.id, test: true });
    await admin.from("project_owner_report_runs").insert({
      project_id: project.id,
      period_key: periodKey(now),
      period_label: label,
      trigger: "test",
      status: problem ? "failed" : "sent",
      recipients: [to],
      subject: mail.subject,
      content_text: mail.text,
      content_html: mail.html,
      error: problem,
      created_by: userData.user.id,
    });
    if (problem) return json({ error: `O e-mail de teste não saiu: ${problem}.` }, 502);
    return json({ status: "sent", to });
  } catch (e) {
    console.error("project-owner-reports", body, e);
    return json({ error: "Erro ao montar o resumo." }, 500);
  }
});
