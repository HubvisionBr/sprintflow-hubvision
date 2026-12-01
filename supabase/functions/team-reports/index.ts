import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  dailyPeriod,
  fmtDate,
  formatDailyText,
  formatWeeklyCaption,
  IMPEDIMENT_LABELS,
  formatWeeklyText,
  isoDay,
  local,
  personName,
  pickActiveSprint,
  projectProgress,
  staleDays,
  weekNumberFromKey,
  weeklyPdfFileName,
  weeklyPeriod,
  type ProgressItem,
  type ProgressSprint,
} from "./format.ts";
import { renderWeeklyPdf, toBase64 } from "./weekly-pdf.ts";

/**
 * Relatórios automáticos da equipe.
 *
 *   * daily  → resumo do dia da equipe toda, no WhatsApp privado de cada gestor.
 *   * weekly → PDF de acompanhamento do Time Inovação com o progresso (%) de cada projeto
 *              marcado como "no relatório semanal", para o grupo geral (com legenda curta).
 *   * custom → mensagem personalizada: o texto digitado na tela Métricas, para o grupo
 *              escolhido (padrão: toda sexta).
 *
 * O SprintFlow monta o conteúdo e entrega pronto para um webhook do n8n, que só faz o envio.
 * A configuração (horário, dias, destinatários, webhook) fica em public.report_settings e
 * cada envio é registrado em public.report_runs.
 *
 * Modos (body JSON):
 *   { "mode": "cron" }                         → chamado pelo pg_cron de hora em hora; envia
 *                                                 o que estiver na hora. Header x-cron-secret.
 *   { "mode": "preview", "type": "daily" }     → só monta e devolve o conteúdo (admin).
 *   { "mode": "send",    "type": "weekly" }    → monta e envia agora (admin).
 *
 * Por isso `verify_jwt = false` em supabase/config.toml: a autenticação é feita aqui dentro
 * (segredo do cron OU JWT de um usuário admin).
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

type ReportType = "daily" | "weekly" | "custom";
type Mode = "cron" | "preview" | "send";

type Settings = {
  report_type: ReportType;
  enabled: boolean;
  send_hour: number;
  weekdays: number[];
  recipients: string[];
  whatsapp_target: string | null;
  message_text?: string | null;
  webhook_url: string | null;
  webhook_secret: string | null;
};

type Project = { id: string; name: string; project_type: string; in_weekly_report: boolean };

type Item = {
  id: string;
  title: string;
  project_id: string | null;
  assignee_id: string | null;
  user_id: string;
  status: string;
  actual_hours: number | null;
  due_date: string | null;
};

type DoneItem = Item & { done_at: string; done_by: string | null };

type Report = {
  report_type: ReportType;
  channel: "whatsapp";
  period: { key: string; start: string; end: string; label: string };
  subject: string;
  text: string;
  html: string | null;
  /** Semanal: o PDF que vai como documento no WhatsApp, com uma legenda curta. */
  document: { file_name: string; mimetype: "application/pdf"; base64: string; caption: string } | null;
  metrics: Record<string, unknown>;
  /** Semanal sem nenhum projeto: não vale a pena mandar para o grupo. */
  empty: boolean;
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// ------------------------------------------------------------
// Dados
// ------------------------------------------------------------

const ITEM_COLUMNS = "id, title, project_id, assignee_id, user_id, status, actual_hours, due_date";

/**
 * Tarefas que chegaram em "Concluído" no período (e continuam lá). Toda tarefa concluída
 * depois de `start` tem updated_at depois disso; o momento exato vem do histórico de
 * atividades, ou de updated_at quando a tarefa não tem histórico.
 */
/** Última vez que cada tarefa chegou em "Concluído" (se foi e voltou, vale a última). */
async function fetchLastDone(admin: SupabaseClient, ids: string[]) {
  const lastDone = new Map<string, { at: string; by: string | null }>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data: acts, error } = await admin
      .from("roadmap_item_activity")
      .select("roadmap_item_id, user_id, created_at")
      .eq("to_value", "done")
      .in("action", ["created", "status_change"])
      .in("roadmap_item_id", ids.slice(i, i + 200))
      .order("created_at", { ascending: true });
    if (error) throw error;
    for (const a of acts ?? []) lastDone.set(a.roadmap_item_id, { at: a.created_at, by: a.user_id });
  }
  return lastDone;
}

async function fetchDone(admin: SupabaseClient, start: Date, end: Date): Promise<DoneItem[]> {
  const { data: candidates, error } = await admin
    .from("roadmap_items")
    .select(`${ITEM_COLUMNS}, updated_at`)
    .eq("status", "done")
    .gte("updated_at", start.toISOString())
    .limit(5000);
  if (error) throw error;

  const lastDone = await fetchLastDone(admin, (candidates ?? []).map((c) => c.id as string));

  const items: DoneItem[] = [];
  for (const c of (candidates ?? []) as (Item & { updated_at: string })[]) {
    const { updated_at, ...it } = c;
    const d = lastDone.get(it.id);
    const doneAt = d?.at ?? updated_at;
    const t = new Date(doneAt).getTime();
    if (t < start.getTime() || t >= end.getTime()) continue;
    items.push({ ...it, done_at: doneAt, done_by: d?.by ?? null });
  }
  return items.sort((a, b) => new Date(a.done_at).getTime() - new Date(b.done_at).getTime());
}

async function fetchOpen(admin: SupabaseClient): Promise<(Item & { status_changed_at?: string | null })[]> {
  const { data, error } = await admin
    .from("roadmap_items")
    // "*": traz status_changed_at (tarefa parada) quando a migration da Onda 1 já rodou.
    .select("*")
    .in("status", ["in_progress", "testing"])
    .order("updated_at", { ascending: false })
    .limit(1000);
  if (error) throw error;
  return (data ?? []) as (Item & { status_changed_at?: string | null })[];
}

/**
 * Tarefas impedidas, com o motivo e desde quando. Se a tabela de impedimentos ainda não
 * existir (migration não aplicada), o relatório sai como antes, sem esta parte.
 */
async function fetchBlocked(admin: SupabaseClient): Promise<(Item & { blocked_at?: string; blocked_category?: string })[]> {
  try {
    const { data: items, error } = await admin
      .from("roadmap_items")
      .select(ITEM_COLUMNS)
      .eq("status", "blocked")
      .limit(500);
    if (error || !items?.length) return [];
    const { data: imps, error: impErr } = await admin
      .from("task_impediments")
      .select("roadmap_item_id, category, created_at")
      .is("resolved_at", null)
      .in("roadmap_item_id", items.map((i) => i.id as string));
    const byItem = new Map(impErr ? [] : (imps ?? []).map((i) => [i.roadmap_item_id as string, i]));
    return (items as Item[]).map((it) => {
      const imp = byItem.get(it.id);
      return { ...it, blocked_at: imp?.created_at as string | undefined, blocked_category: imp?.category as string | undefined };
    });
  } catch {
    return [];
  }
}

async function fetchOverdue(admin: SupabaseClient, now: Date): Promise<Item[]> {
  const { data, error } = await admin
    .from("roadmap_items")
    .select(ITEM_COLUMNS)
    .neq("status", "done")
    .not("due_date", "is", null)
    .lt("due_date", now.toISOString())
    .order("due_date", { ascending: true })
    .limit(500);
  if (error) throw error;
  return (data ?? []) as Item[];
}

async function fetchLookups(admin: SupabaseClient) {
  const [{ data: projects, error: pErr }, { data: profiles, error: prErr }] = await Promise.all([
    admin.from("projects").select("id, name, project_type, in_weekly_report"),
    // "*": funciona antes e depois da migration do apelido (display_name).
    admin.from("profiles").select("*"),
  ]);
  if (pErr) throw pErr;
  if (prErr) throw prErr;
  return {
    projects: new Map((projects ?? []).map((p) => [p.id, p as Project])),
    // Nome de cada pessoa no relatório: o apelido, ou o e-mail enquanto não houver apelido.
    emails: new Map(
      (profiles ?? []).map((p) => [p.id as string, ((p.display_name as string | null)?.trim() || p.email) as string | null])
    ),
  };
}

// ------------------------------------------------------------
// Relatório diário (WhatsApp, no privado de cada gestor)
// ------------------------------------------------------------

async function buildDaily(admin: SupabaseClient, settings: Settings, now: Date): Promise<Report> {
  const period = dailyPeriod(now, settings.weekdays);
  const [done, open, overdue, blocked, { projects, emails }] = await Promise.all([
    fetchDone(admin, period.start, period.end),
    fetchOpen(admin),
    fetchOverdue(admin, now),
    fetchBlocked(admin),
    fetchLookups(admin),
  ]);

  const projectName = (id: string | null) => (id ? projects.get(id)?.name ?? "Sem projeto" : "Sem projeto");
  const toTask = (it: Item & { done_by?: string | null; status_changed_at?: string | null }) => ({
    title: it.title,
    project: projectName(it.project_id),
    person: personName(emails.get(it.assignee_id ?? it.done_by ?? it.user_id)),
    hours: it.actual_hours,
    status: it.status,
    due_date: it.due_date,
    stale_days: staleDays(it.status, it.status_changed_at, now),
  });

  const { text, totalHours, people } = formatDailyText({
    now,
    periodStart: period.start,
    periodEnd: period.end,
    done: done.map(toTask),
    open: open.map(toTask),
    overdue: overdue.map(toTask),
    blocked: blocked.map((it) => ({
      ...toTask(it),
      blocked_days: it.blocked_at
        ? Math.max(0, Math.floor((now.getTime() - new Date(it.blocked_at).getTime()) / 86_400_000))
        : null,
      blocked_reason: it.blocked_category ? IMPEDIMENT_LABELS[it.blocked_category] ?? null : null,
    })),
  });

  return {
    report_type: "daily",
    channel: "whatsapp",
    period: {
      key: period.key,
      start: period.start.toISOString(),
      end: period.end.toISOString(),
      label: `${fmtDate(period.start)} a ${fmtDate(period.end)}`,
    },
    subject: `Resumo diário da equipe · ${fmtDate(now)}`,
    text,
    html: null,
    metrics: {
      done: done.length,
      hours: Math.round(totalHours * 10) / 10,
      open: open.length,
      overdue: overdue.length,
      people,
    },
    document: null,
    empty: false,
  };
}

// ------------------------------------------------------------
// Relatório semanal (progresso por projeto, para o grupo de WhatsApp)
// ------------------------------------------------------------

async function buildWeekly(admin: SupabaseClient, settings: Settings, now: Date): Promise<Report> {
  const period = weeklyPeriod(now);
  const { projects } = await fetchLookups(admin);
  // Só o que não é interno: projetos marcados para o relatório semanal.
  const marked = [...projects.values()].filter((p) => p.in_weekly_report);
  const ids = marked.map((p) => p.id);

  const [{ data: items, error: itemsErr }, { data: sprints, error: sprintsErr }] = ids.length
    ? await Promise.all([
        admin
          .from("roadmap_items")
          .select("id, project_id, sprint_id, status, created_at, updated_at")
          .in("project_id", ids)
          .limit(20000),
        // Uma linha por projeto da sprint: a sprint da equipe conta em cada projeto dela.
        admin
          .from("sprint_projects")
          .select("project_id, sprints!inner(id, start_date, end_date, status)")
          .in("project_id", ids)
          .neq("sprints.status", "completed")
          .then((r) => ({
            ...r,
            data: (r.data ?? []).map((row) => ({
              project_id: row.project_id as string,
              ...(row as unknown as { sprints: Record<string, unknown> }).sprints,
            })),
          })),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (itemsErr) throw itemsErr;
  if (sprintsErr) throw sprintsErr;

  type Row = { id: string; project_id: string; sprint_id: string | null; status: string; created_at: string; updated_at: string };
  const rows = (items ?? []) as Row[];
  const lastDone = await fetchLastDone(
    admin,
    rows.filter((r) => r.status === "done").map((r) => r.id)
  );

  const progress = marked
    .map((p) => {
      const own: ProgressItem[] = rows
        .filter((r) => r.project_id === p.id)
        .map((r) => ({
          status: r.status,
          sprint_id: r.sprint_id,
          created_at: r.created_at,
          done_at: r.status === "done" ? lastDone.get(r.id)?.at ?? r.updated_at : null,
        }));
      const sprint = pickActiveSprint(
        ((sprints ?? []) as (ProgressSprint & { project_id: string })[]).filter((s) => s.project_id === p.id),
        now
      );
      return { name: p.name, sprint: !!sprint, ...projectProgress(own, sprint, period.start) };
    })
    // Projeto sem nenhuma tarefa (no escopo) não tem progresso para mostrar.
    .filter((p) => p.total > 0);

  const periodLabel = `${fmtDate(period.start)} a ${fmtDate(period.end)}`;
  const weekNumber = weekNumberFromKey(period.key);
  const pdf = await renderWeeklyPdf({
    periodStart: period.start,
    periodEnd: period.end,
    generatedAt: now,
    weekNumber,
    projects: progress,
    // Texto complementar digitado na tela Métricas ("Principais entregas").
    highlights: settings.message_text,
  });
  const fileName = weeklyPdfFileName(period.start, period.end, weekNumber);

  return {
    report_type: "weekly",
    channel: "whatsapp",
    period: { key: period.key, start: period.start.toISOString(), end: period.end.toISOString(), label: periodLabel },
    subject: `Time Inovação · Acompanhamento semanal · ${periodLabel}`,
    // Versão em texto: fica no histórico e serve de reserva se o n8n ainda não manda o PDF.
    text: formatWeeklyText({ periodStart: period.start, periodEnd: period.end, projects: progress }),
    html: null,
    document: {
      file_name: fileName,
      mimetype: "application/pdf",
      base64: toBase64(pdf),
      caption: formatWeeklyCaption({ periodStart: period.start, periodEnd: period.end, weekNumber, projects: progress }),
    },
    metrics: {
      projects: progress.map(({ name, pct, delta, done, total, sprint }) => ({ name, pct, delta, done, total, sprint })),
      pdf: { file_name: fileName, bytes: pdf.length },
      highlights: !!settings.message_text?.trim(),
    },
    // Sem nenhum projeto para mostrar, o envio automático é pulado.
    empty: progress.length === 0,
  };
}

// ------------------------------------------------------------
// Mensagem personalizada (texto digitado, para o grupo escolhido)
// ------------------------------------------------------------

function buildCustom(settings: Settings, now: Date): Report {
  const text = (settings.message_text ?? "").trim();
  const day = now.toISOString();
  return {
    report_type: "custom",
    channel: "whatsapp",
    // Uma por dia: o cron não repete se a função rodar de novo na mesma hora.
    period: { key: `custom:${isoDay(now)}`, start: day, end: day, label: fmtDate(now) },
    subject: `Mensagem personalizada · ${fmtDate(now)}`,
    text,
    html: null,
    document: null,
    metrics: { chars: text.length },
    // Sem texto: o envio automático é pulado.
    empty: !text,
  };
}

// ------------------------------------------------------------
// Envio para o n8n + registro
// ------------------------------------------------------------

/** Para onde vai cada relatório: números dos gestores (diário) ou o grupo (semanal/personalizada). */
function targets(settings: Settings): string[] {
  if (settings.report_type === "daily") return settings.recipients.filter(Boolean);
  return settings.whatsapp_target ? [settings.whatsapp_target] : [];
}

function missingConfig(settings: Settings): string | null {
  if (!settings.webhook_url) return "Configure o webhook do n8n antes de enviar.";
  if (!targets(settings).length) {
    return settings.report_type === "daily"
      ? "Informe pelo menos um número de WhatsApp."
      : "Informe o grupo do WhatsApp.";
  }
  if (settings.report_type === "custom" && !settings.message_text?.trim()) {
    return "Escreva a mensagem antes de enviar.";
  }
  return null;
}

async function deliver(
  admin: SupabaseClient,
  settings: Settings,
  report: Report,
  trigger: "cron" | "manual",
  userId: string | null
) {
  const recipients = targets(settings);

  const base = {
    report_type: report.report_type,
    period_key: report.period.key,
    period_start: report.period.start,
    period_end: report.period.end,
    trigger,
    channel: report.channel,
    recipients,
    subject: report.subject,
    content_text: report.text,
    content_html: report.html,
    metrics: report.metrics,
    created_by: userId,
  };

  if (report.empty && trigger === "cron") {
    await admin.from("report_runs").insert({
      ...base,
      status: "skipped",
      error: report.report_type === "custom" ? "Mensagem em branco." : "Nenhuma entrega no período.",
    });
    return { status: "skipped" as const };
  }

  let error: string | null = null;
  try {
    const res = await fetch(settings.webhook_url!, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(settings.webhook_secret ? { "x-sprintflow-secret": settings.webhook_secret } : {}),
      },
      body: JSON.stringify({
        report_type: report.report_type,
        channel: report.channel,
        trigger,
        period: report.period,
        // Um envio por destino: números (diário) ou o id do grupo (semanal).
        whatsapp_targets: recipients,
        subject: report.subject,
        text: report.text,
        // Semanal: o n8n manda o PDF como documento (sendMedia), com a legenda.
        document: report.document,
        metrics: report.metrics,
      }),
      // O n8n só responde depois de entregar; com o PDF a Evolution demora um pouco mais.
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) {
      error = `O n8n respondeu ${res.status}: ${(await res.text()).slice(0, 300)}`;
    }
  } catch (e) {
    error = `Não foi possível falar com o n8n: ${e instanceof Error ? e.message : String(e)}`;
  }

  const { data: run } = await admin
    .from("report_runs")
    .insert({ ...base, status: error ? "failed" : "sent", error })
    .select("id")
    .single();
  return { status: error ? ("failed" as const) : ("sent" as const), error, run_id: run?.id ?? null };
}

function build(admin: SupabaseClient, settings: Settings, now: Date): Promise<Report> {
  if (settings.report_type === "daily") return buildDaily(admin, settings, now);
  if (settings.report_type === "custom") return Promise.resolve(buildCustom(settings, now));
  return buildWeekly(admin, settings, now);
}

// ------------------------------------------------------------
// Handler
// ------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  let body: { mode?: Mode; type?: ReportType };
  try {
    body = await req.json();
  } catch {
    return json({ error: "JSON inválido no corpo da requisição." }, 400);
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const now = new Date();

  const { data: settingsRows, error: settingsErr } = await admin.from("report_settings").select("*");
  if (settingsErr) return json({ error: "Erro ao ler a configuração dos relatórios." }, 500);
  const settingsByType = new Map((settingsRows ?? []).map((s) => [s.report_type as ReportType, s as Settings]));

  // --- pg_cron ---
  if (body.mode === "cron") {
    const secret = req.headers.get("x-cron-secret");
    const { data: ok } = secret
      ? await admin.rpc("verify_team_reports_cron_secret", { _secret: secret })
      : { data: false };
    if (!ok) return json({ error: "Não autorizado." }, 401);

    const p = local(now);
    const results: Record<string, unknown> = {};
    for (const settings of settingsByType.values()) {
      const due = settings.enabled && settings.send_hour === p.hour && settings.weekdays.includes(p.weekday);
      if (!due) continue;
      // Mensagem em branco não é "falta configurar": cai no "Pulado" do histórico.
      const problem = missingConfig(settings);
      if (problem && !(settings.report_type === "custom" && !settings.message_text?.trim())) {
        results[settings.report_type] = { status: "not_configured", error: problem };
        continue;
      }
      try {
        const report = await build(admin, settings, now);
        const { data: already } = await admin
          .from("report_runs")
          .select("id")
          .eq("report_type", settings.report_type)
          .eq("period_key", report.period.key)
          .eq("trigger", "cron")
          .in("status", ["sent", "skipped"])
          .limit(1);
        if (already?.length) {
          results[settings.report_type] = { status: "already_sent" };
          continue;
        }
        results[settings.report_type] = await deliver(admin, settings, report, "cron", null);
      } catch (e) {
        console.error("team-reports cron", settings.report_type, e);
        results[settings.report_type] = { status: "error", error: e instanceof Error ? e.message : String(e) };
      }
    }
    return json({ ran_at: now.toISOString(), results });
  }

  // --- tela de Métricas (admin) ---
  if (body.mode !== "preview" && body.mode !== "send") {
    return json({ error: 'Use "mode": "preview" ou "send".' }, 400);
  }
  if (body.type !== "daily" && body.type !== "weekly" && body.type !== "custom") {
    return json({ error: 'Use "type": "daily", "weekly" ou "custom".' }, 400);
  }

  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Não autorizado." }, 401);
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) return json({ error: "Não autorizado." }, 401);
  const { data: isAdmin } = await admin.rpc("has_role", { _user_id: userData.user.id, _role: "admin" });
  if (!isAdmin) return json({ error: "Apenas administradores podem gerar relatórios." }, 403);

  const settings = settingsByType.get(body.type);
  if (!settings) return json({ error: "Configuração do relatório não encontrada." }, 404);

  try {
    const report = await build(admin, settings, now);
    if (body.mode === "preview") {
      return json({ ...report, warning: missingConfig(settings) });
    }
    const problem = missingConfig(settings);
    if (problem) return json({ error: problem }, 400);
    const result = await deliver(admin, settings, report, "manual", userData.user.id);
    if (result.status === "failed") return json({ error: result.error }, 502);
    return json({ ...result, report });
  } catch (e) {
    console.error("team-reports", body, e);
    return json({ error: "Erro ao montar o relatório." }, 500);
  }
});
