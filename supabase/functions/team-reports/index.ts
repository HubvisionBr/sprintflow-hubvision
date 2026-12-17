import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  activeProfileLabel,
  buildWeeklyReport,
  confirmReason,
  creditUserId,
  dailyWindow,
  daysSince,
  fetchAllPages,
  fillWeeklyContent,
  fmtClock,
  fmtDate,
  formatDailyText,
  formatWeeklyCaption,
  formatWeeklyText,
  historyStart,
  IMPEDIMENT_LABELS,
  INACTIVE_PERSON,
  isActiveProject,
  isOverdueForReport,
  isWeeklyDraftTime,
  isoDay,
  local,
  localMidnight,
  personName,
  weekNumberFromKey,
  weeklyContentFor,
  weeklyPdfFileName,
  weeklyWindow,
  type ChangeEvent,
  type DailyPlanning,
  type ReportProfile,
  type WeeklyItemRow,
} from "./format.ts";
import { AiError, writeWeeklyTexts } from "./ai.ts";
import { renderWeeklyPdf, toBase64 } from "./weekly-pdf.ts";

/**
 * Relatórios automáticos da equipe.
 *
 *   * daily  → resumo da equipe toda, no WhatsApp privado de cada gestor: o que foi
 *              concluído das 06h às 18h do próprio dia (Brasília) e o que está em andamento,
 *              impedido, atrasado ou aguardando o QA agora, só de projetos ativos. O que está
 *              em Fazendo com a sprint vencida ou parado há dias vira "a confirmar".
 *   * weekly → PDF de acompanhamento do Time Inovação, de sexta 18h a sexta 18h, para o grupo
 *              geral: todo projeto com entrega na semana, o avanço e a previsão de cada um.
 *              Só fica de fora o projeto escondido na tela Disparos. Duas horas antes, a IA
 *              escreve as frases e as demandas principais que estiverem em branco e os Admins
 *              recebem um aviso para revisar; o que o Admin salvar sempre vale.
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
 *   { "mode": "weekly_content" }               → projetos da semana e os textos já revisados (admin).
 *   { "mode": "weekly_phrases" }               → o mesmo, com frases e demandas novas da IA (admin).
 *                                                 Só devolve: quem grava é a tela, depois da revisão.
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
type Mode = "cron" | "preview" | "send" | "weekly_content" | "weekly_phrases";

type Settings = {
  report_type: ReportType;
  enabled: boolean;
  send_hour: number;
  weekdays: number[];
  recipients: string[];
  whatsapp_target: string | null;
  message_text?: string | null;
  /** Semanal: frases e texto complementar revisados, com a semana a que pertencem. */
  weekly_content?: unknown;
  webhook_url: string | null;
  webhook_secret: string | null;
};

type Project = { id: string; name: string; project_type: string; status?: string | null; hide_from_weekly?: boolean };

type Item = {
  id: string;
  title: string;
  project_id: string | null;
  sprint_id: string | null;
  assignee_id: string | null;
  user_id: string;
  status: string;
  actual_hours: number | null;
  due_date: string | null;
  /** Colunas do QA (null antes da migration 20261227000000_qa_teste). */
  qa_approved_by?: string | null;
  qa_entered_at?: string | null;
  status_changed_at?: string | null;
};

type DoneItem = Item & { done_at: string; done_by: string | null; done_from: string | null };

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
// Toda consulta que pode passar de 1000 linhas é paginada (fetchAllPages) com ordem
// estável: o PostgREST corta em 1000 sem avisar.
// ------------------------------------------------------------

const ITEM_COLUMNS = "id, title, project_id, sprint_id, assignee_id, user_id, status, actual_hours, due_date";
/** Listas de ids no filtro .in(): em pedaços, para a URL não ficar enorme. */
const ID_CHUNK = 200;

const chunks = <T>(list: T[], size = ID_CHUNK) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** Última vez que cada tarefa chegou em "Concluído" (se foi e voltou, vale a última). */
async function fetchLastDone(admin: SupabaseClient, ids: string[]) {
  const lastDone = new Map<string, { at: string; by: string | null; from: string | null }>();
  for (const part of chunks(ids)) {
    const acts = await fetchAllPages<{ roadmap_item_id: string; user_id: string | null; created_at: string; from_value: string | null }>(
      (from, to) =>
        admin
          .from("roadmap_item_activity")
          .select("roadmap_item_id, user_id, created_at, from_value")
          .eq("to_value", "done")
          .in("action", ["created", "status_change"])
          .in("roadmap_item_id", part)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to)
    );
    for (const a of acts) lastDone.set(a.roadmap_item_id, { at: a.created_at, by: a.user_id, from: a.from_value });
  }
  return lastDone;
}

/**
 * Tarefas que chegaram em "Concluído" no período [start, end) e continuam lá. Toda tarefa
 * concluída depois de `start` tem updated_at depois disso; o momento exato vem do
 * histórico de atividades, ou de updated_at quando a tarefa não tem histórico.
 */
async function fetchDone(admin: SupabaseClient, start: Date, end: Date): Promise<DoneItem[]> {
  // "*": traz as colunas do QA quando a migration delas já rodou.
  const candidates = await fetchAllPages<Item & { updated_at: string }>((from, to) =>
    admin
      .from("roadmap_items")
      .select("*")
      .eq("status", "done")
      .gte("updated_at", start.toISOString())
      .order("id", { ascending: true })
      .range(from, to)
  );

  const lastDone = await fetchLastDone(admin, candidates.map((c) => c.id));

  const items: DoneItem[] = [];
  for (const c of candidates) {
    const { updated_at, ...it } = c;
    const d = lastDone.get(it.id);
    const doneAt = d?.at ?? updated_at;
    const t = new Date(doneAt).getTime();
    if (t < start.getTime() || t >= end.getTime()) continue;
    items.push({ ...it, done_at: doneAt, done_by: d?.by ?? null, done_from: d?.from ?? null });
  }
  return items.sort((a, b) => new Date(a.done_at).getTime() - new Date(b.done_at).getTime());
}

/** Em andamento e em teste, agora. */
async function fetchOpen(admin: SupabaseClient): Promise<Item[]> {
  // "*": traz status_changed_at e qa_entered_at quando as migrations já rodaram.
  return fetchAllPages<Item>((from, to) =>
    admin
      .from("roadmap_items")
      .select("*")
      .in("status", ["in_progress", "testing"])
      .order("id", { ascending: true })
      .range(from, to)
  );
}

/**
 * Tarefas impedidas, com o motivo e desde quando. Se a tabela de impedimentos ainda não
 * existir (migration não aplicada), o relatório sai como antes, sem esta parte.
 */
async function fetchBlocked(admin: SupabaseClient): Promise<(Item & { blocked_at?: string; blocked_category?: string })[]> {
  try {
    const items = await fetchAllPages<Item>((from, to) =>
      admin
        .from("roadmap_items")
        .select(ITEM_COLUMNS)
        .eq("status", "blocked")
        .order("id", { ascending: true })
        .range(from, to)
    );
    if (!items.length) return [];
    const byItem = new Map<string, { created_at: string; category: string }>();
    try {
      for (const part of chunks(items.map((i) => i.id))) {
        const imps = await fetchAllPages<{ roadmap_item_id: string; category: string; created_at: string }>((from, to) =>
          admin
            .from("task_impediments")
            .select("roadmap_item_id, category, created_at")
            .is("resolved_at", null)
            .in("roadmap_item_id", part)
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to)
        );
        for (const i of imps) byItem.set(i.roadmap_item_id, i);
      }
    } catch {
      // Sem a tabela de impedimentos: só não mostra motivo e dias.
    }
    return items.map((it) => {
      const imp = byItem.get(it.id);
      return { ...it, blocked_at: imp?.created_at, blocked_category: imp?.category };
    });
  } catch {
    return [];
  }
}

/** Prazo antes de hoje (dia de Brasília); sem concluídas, impedidas e backlog sem sprint. */
async function fetchOverdue(admin: SupabaseClient, now: Date): Promise<Item[]> {
  const rows = await fetchAllPages<Item>((from, to) =>
    admin
      .from("roadmap_items")
      .select(ITEM_COLUMNS)
      .not("status", "in", "(done,blocked)")
      .not("due_date", "is", null)
      .lt("due_date", localMidnight(now).toISOString())
      .order("id", { ascending: true })
      .range(from, to)
  );
  return rows
    .filter((it) => isOverdueForReport(it, now))
    .sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""));
}

async function fetchProjects(admin: SupabaseClient) {
  const projects = await fetchAllPages<Project>((from, to) =>
    admin
      .from("projects")
      // "*": funciona antes e depois da migration que cria hide_from_weekly.
      .select("*")
      .order("id", { ascending: true })
      .range(from, to)
  );
  return new Map(projects.map((p) => [p.id, p]));
}

async function fetchProfiles(admin: SupabaseClient) {
  // "*": funciona antes e depois das migrations do apelido (display_name) e de is_active.
  const profiles = await fetchAllPages<ReportProfile>((from, to) =>
    admin.from("profiles").select("*").order("id", { ascending: true }).range(from, to)
  );
  return new Map(profiles.map((p) => [p.id, p]));
}

/** Último dia (AAAA-MM-DD) das sprints pedidas. */
async function fetchSprintEnds(admin: SupabaseClient, ids: string[]) {
  const ends = new Map<string, string>();
  for (const part of chunks([...new Set(ids)])) {
    const { data, error } = await admin.from("sprints").select("id, end_date").in("id", part);
    if (error) throw error;
    for (const s of data ?? []) ends.set(s.id, s.end_date);
  }
  return ends;
}

/**
 * Andamento do planning atual, pelas mesmas funções da tela do Gestor (inclui as atividades do
 * planning que ainda estão no Backlog sem projeto). Se falhar, o resumo sai sem esta parte.
 */
async function fetchPlanning(admin: SupabaseClient): Promise<DailyPlanning | null> {
  try {
    const { data: plan, error } = await admin
      .from("weekly_plannings")
      .select("id, sprint_number, week_start, week_end")
      .eq("status", "active")
      .order("week_start", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (!plan) return null;
    type Scope = { item_id: string; planned: boolean };
    const read = (fn: "manager_scope" | "manager_inbox") =>
      fetchAllPages<Scope>((from, to) =>
        admin.rpc(fn, { _planning_id: plan.id }).order("item_id", { ascending: true }).range(from, to)
      );
    const [tasks, inbox] = await Promise.all([read("manager_scope"), read("manager_inbox")]);
    const ids = tasks.filter((t) => t.planned).map((t) => t.item_id);
    const count: Record<string, number> = {};
    for (const part of chunks(ids)) {
      const { data, error: itemsErr } = await admin.from("roadmap_items").select("id, status").in("id", part);
      if (itemsErr) throw itemsErr;
      for (const r of data ?? []) count[r.status] = (count[r.status] ?? 0) + 1;
    }
    const day = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
    const dates = `${day(plan.week_start)} a ${day(plan.week_end)}`;
    return {
      label: plan.sprint_number ? `Sprint ${plan.sprint_number} (${dates})` : dates,
      total: ids.length + inbox.filter((i) => i.planned).length,
      done: count.done ?? 0,
      inProgress: count.in_progress ?? 0,
      testing: count.testing ?? 0,
      blocked: count.blocked ?? 0,
    };
  } catch (e) {
    console.error("team-reports: andamento do planning", e);
    return null;
  }
}

// ------------------------------------------------------------
// Relatório diário (WhatsApp, no privado de cada gestor)
// ------------------------------------------------------------

async function buildDaily(admin: SupabaseClient, settings: Settings, now: Date): Promise<Report> {
  const period = dailyWindow(now, settings.weekdays);
  const [doneSince, openRows, overdueRows, blockedRows, projects, profiles, planning] = await Promise.all([
    fetchDone(admin, period.outsideStart, period.end),
    fetchOpen(admin),
    fetchOverdue(admin, now),
    fetchBlocked(admin),
    fetchProjects(admin),
    fetchProfiles(admin),
    fetchPlanning(admin),
  ]);

  // Projeto concluído ou suspenso: o que ficou aberto nele não é trabalho de agora. As
  // concluídas do dia continuam valendo, seja qual for o projeto.
  const live = (it: Item) => !it.project_id || isActiveProject(projects.get(it.project_id));
  const openAll = openRows.filter(live);
  const overdue = overdueRows.filter(live);
  const blocked = blockedRows.filter(live);
  const sprintEnds = await fetchSprintEnds(admin, openAll.flatMap((it) => it.sprint_id ?? []));

  const startMs = period.start.getTime();
  const done = doneSince.filter((it) => new Date(it.done_at).getTime() >= startMs);
  const outside = doneSince.filter((it) => new Date(it.done_at).getTime() < startMs);

  const projectName = (id: string | null) => (id ? projects.get(id)?.name ?? "Sem projeto" : "Sem projeto");
  // Conta desativada ou aposentada (old_…) não ganha seção própria: vai para o grupo
  // "Sem responsável ativo", mas continua nos totais.
  const person = (userId: string) => {
    const label = activeProfileLabel(profiles.get(userId));
    return label ? personName(label) : INACTIVE_PERSON;
  };
  const toTask = (it: Item, personId: string) => ({
    title: it.title,
    project: projectName(it.project_id),
    person: person(personId),
    hours: it.actual_hours,
    status: it.status,
    due_date: it.due_date,
  });
  const owner = (it: Item) => it.assignee_id ?? it.user_id;

  // Em teste a tarefa está com o QA: não é "parada" de quem fez; vai para "Aguardando QA".
  const doing = openAll
    .filter((it) => it.status === "in_progress")
    .map((it) => ({ it, confirm: confirmReason(it, it.sprint_id ? sprintEnds.get(it.sprint_id) : null, now) }));
  const open = doing.filter((d) => !d.confirm).map((d) => d.it);
  const toConfirm = doing.flatMap((d) => (d.confirm ? [{ ...toTask(d.it, owner(d.it)), confirm: d.confirm }] : []));
  const awaitingQa = openAll.filter((it) => it.status === "testing");

  const { text, totalHours, people } = formatDailyText({
    now,
    periodStart: period.start,
    periodEnd: period.end,
    closed: period.closed,
    outside: { tasks: outside.map((it) => toTask(it, creditUserId(it))), since: period.outsideStart },
    // Aprovação do QA conta para o responsável (ou quem criou), nunca para quem aprovou.
    done: done.map((it) => toTask(it, creditUserId(it))),
    planning,
    open: open.map((it) => toTask(it, owner(it))),
    toConfirm,
    overdue: overdue.map((it) => toTask(it, owner(it))),
    blocked: blocked.map((it) => ({
      ...toTask(it, owner(it)),
      blocked_days: daysSince(it.blocked_at, now),
      blocked_reason: it.blocked_category ? IMPEDIMENT_LABELS[it.blocked_category] ?? null : null,
    })),
    awaitingQa: awaitingQa.map((it) => ({
      ...toTask(it, owner(it)),
      qa_days: daysSince(it.qa_entered_at ?? it.status_changed_at, now),
    })),
  });

  return {
    report_type: "daily",
    channel: "whatsapp",
    period: {
      key: period.key,
      start: period.start.toISOString(),
      end: period.end.toISOString(),
      label: `${fmtDate(period.start)}, das ${fmtClock(period.start)} às ${fmtClock(period.end)}`,
    },
    subject: `Resumo diário da equipe · ${fmtDate(period.start)}`,
    text,
    html: null,
    metrics: {
      done: done.length,
      done_outside_hours: outside.length,
      // Horas das tarefas concluídas no período (o nome do campo não muda para o n8n).
      hours: Math.round(totalHours * 10) / 10,
      open: open.length,
      to_confirm: toConfirm.length,
      planning,
      overdue: overdue.length,
      awaiting_qa: awaitingQa.length,
      blocked: blocked.length,
      people,
    },
    document: null,
    empty: false,
  };
}

// ------------------------------------------------------------
// Relatório semanal (progresso por projeto, para o grupo de WhatsApp)
// ------------------------------------------------------------

type ActivityRow = { roadmap_item_id: string; created_at: string; from_value: string | null; to_value: string | null };

/** Trocas de status (criação inclusive) desde `since`, de todas as tarefas, em ordem. */
async function fetchStatusEvents(admin: SupabaseClient, since: Date, itemIds: Set<string>): Promise<ChangeEvent[]> {
  const rows = await fetchAllPages<ActivityRow>((from, to) =>
    admin
      .from("roadmap_item_activity")
      .select("roadmap_item_id, created_at, from_value, to_value")
      .in("action", ["created", "status_change"])
      .gte("created_at", since.toISOString())
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)
  );
  return rows
    .filter((r) => itemIds.has(r.roadmap_item_id))
    .map((r) => ({ item_id: r.roadmap_item_id, at: r.created_at, from: r.from_value, to: r.to_value }));
}

/** Os projetos que andaram na semana, com os números de cada um. */
async function loadWeek(admin: SupabaseClient, settings: Settings, now: Date) {
  const period = weeklyWindow(now, settings.weekdays, settings.send_hour);
  const projects = [...(await fetchProjects(admin)).values()].filter((p) => !p.hide_from_weekly);
  const visible = new Set(projects.map((p) => p.id));
  const items = (
    await fetchAllPages<WeeklyItemRow>((from, to) =>
      admin
        .from("roadmap_items")
        .select("id, project_id, title, status, actual_minutes")
        .not("project_id", "is", null)
        .order("id", { ascending: true })
        .range(from, to)
    )
  ).filter((it) => visible.has(it.project_id));
  const statusEvents = await fetchStatusEvents(admin, historyStart(period.end), new Set(items.map((i) => i.id)));
  const content = weeklyContentFor(settings.weekly_content, period.key);
  const report = buildWeeklyReport({ projects, items, statusEvents, period });
  for (const p of report.projects) p.phrase = content.phrases[p.id!]?.trim() || null;
  return { period, report, content };
}

/** Aviso no sininho (e por e-mail, se ligado) dos Admins. Falhar aqui não atrapalha o envio. */
async function notifyAdmins(admin: SupabaseClient, title: string, body: string) {
  const { data: roles } = await admin.from("user_roles").select("user_id").eq("role", "admin");
  const ids = [...new Set((roles ?? []).map((r) => r.user_id as string))];
  if (!ids.length) return;
  const { data: people } = await admin.from("profiles").select("*").in("id", ids);
  const rows = ((people ?? []) as ReportProfile[])
    .filter((p) => activeProfileLabel(p))
    .map((p) => ({ user_id: p.id, type: "weekly_ready", title, body }));
  if (!rows.length) return;
  const { error } = await admin.from("notifications").insert(rows);
  if (error) console.error("team-reports: não avisou os Admins", error.message);
}

/**
 * A IA preenche o que estiver em branco nos textos da semana e grava. Roda uma vez por semana
 * (ai_at): depois disso, campo em branco é escolha do Admin. Erro da IA vira aviso e o PDF
 * sai sem essa parte.
 */
async function draftWeeklyTexts(admin: SupabaseClient, settings: Settings, now: Date, lastCall: boolean) {
  const { period, report, content } = await loadWeek(admin, settings, now);
  if (content.ai_at) return { status: "already_drafted" as const };
  if (!report.projects.length) return { status: "empty" as const };
  const missing = !content.highlights.trim() || report.projects.some((p) => !p.phrase);
  if (!missing) return { status: "already_written" as const };
  try {
    const draft = await writeWeeklyTexts(admin, report.projects);
    // Lê de novo: o Admin pode ter salvo enquanto a IA escrevia.
    const { data: fresh, error: readErr } = await admin
      .from("report_settings")
      .select("weekly_content")
      .eq("report_type", "weekly")
      .single();
    if (readErr) throw readErr;
    const next = fillWeeklyContent(weeklyContentFor(fresh.weekly_content, period.key), draft, now);
    // Uma parte falhou: sem ai_at, a hora do envio tenta de novo o que ficou em branco.
    if (draft.warning && !lastCall) next.ai_at = null;
    const { error } = await admin.from("report_settings").update({ weekly_content: next }).eq("report_type", "weekly");
    if (error) throw error;
    settings.weekly_content = next;
    if (!lastCall) {
      await notifyAdmins(
        admin,
        "Relatório semanal pronto para revisar",
        `${draft.warning ? "A IA escreveu só uma parte dos textos e tenta o resto na hora do envio." : "A IA escreveu as demandas principais."} O PDF vai para o grupo às ${settings.send_hour}h. Para mudar algo, abra Configurações, Disparos, Revisar textos.`
      );
    } else if (draft.warning) {
      await notifyAdmins(admin, "Relatório semanal saiu incompleto", `Parte dos textos da IA ficou de fora. ${draft.warning}`);
    }
    return { status: "drafted" as const, warning: draft.warning };
  } catch (e) {
    console.error("team-reports: textos da semana", e);
    const reason = e instanceof AiError ? e.message : "Não foi possível escrever os textos.";
    await notifyAdmins(
      admin,
      lastCall ? "Relatório semanal saiu sem os textos da IA" : "A IA não escreveu os textos do semanal",
      lastCall ? reason : `${reason} Vou tentar de novo às ${settings.send_hour}h. Você também pode escrever em Configurações, Disparos, Revisar textos.`
    );
    return { status: "error" as const, error: reason };
  }
}

async function buildWeekly(admin: SupabaseClient, settings: Settings, now: Date): Promise<Report> {
  const { period, report, content } = await loadWeek(admin, settings, now);
  const { projects, inProgress } = report;
  const periodLabel = `${fmtDate(period.labelStart)} a ${fmtDate(period.labelEnd)}`;
  const weekNumber = weekNumberFromKey(period.key);
  const labels = { periodStart: period.labelStart, periodEnd: period.labelEnd };
  const pdf = await renderWeeklyPdf({
    ...labels,
    generatedAt: now,
    weekNumber,
    projects,
    inProgress,
    previousDeliveries: report.previousDeliveries,
    highlights: content.highlights,
  });
  const fileName = weeklyPdfFileName(period.labelStart, period.labelEnd, weekNumber);

  return {
    report_type: "weekly",
    channel: "whatsapp",
    period: { key: period.key, start: period.start.toISOString(), end: period.end.toISOString(), label: periodLabel },
    subject: `Time Inovação · Acompanhamento semanal · ${periodLabel}`,
    // Versão em texto: fica no histórico e serve de reserva se o n8n ainda não manda o PDF.
    text: formatWeeklyText({ ...labels, projects, inProgress }),
    html: null,
    document: {
      file_name: fileName,
      mimetype: "application/pdf",
      base64: toBase64(pdf),
      caption: formatWeeklyCaption({ ...labels, weekNumber, projects }),
    },
    metrics: {
      projects: projects.map(({ titles: _titles, done: _done, ...p }) => p),
      in_progress: inProgress,
      deliveries: report.deliveries,
      previous_deliveries: report.previousDeliveries,
      pdf: { file_name: fileName, bytes: pdf.length },
      highlights: !!content.highlights.trim(),
    },
    // Semana sem nenhuma entrega: o envio automático é pulado.
    empty: projects.length === 0,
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

/** Aviso do registro feito antes do envio; some quando o n8n responde. */
const PENDING_ERROR =
  "Sem confirmação do n8n: o envio foi interrompido antes da resposta (a mensagem pode ter saído ou não).";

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

  // O registro vem ANTES do envio: se a função cair esperando o n8n (ou o cron desistir),
  // o histórico mostra a tentativa. Fica como "Falhou" com este aviso até a resposta
  // chegar e virar "Enviado" ou a falha real (sem status novo: a tela já sabe mostrar).
  const { data: pending, error: pendingErr } = await admin
    .from("report_runs")
    .insert({ ...base, status: "failed", error: PENDING_ERROR })
    .select("id")
    .single();
  if (pendingErr) console.error("team-reports: não registrou o envio antes de mandar", pendingErr);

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

  const final = { status: error ? "failed" : "sent", error };
  let runId: string | null = pending?.id ?? null;
  if (runId) {
    const { error: updErr } = await admin.from("report_runs").update(final).eq("id", runId);
    if (updErr) console.error("team-reports: não atualizou o histórico do envio", runId, updErr);
  } else {
    // Sem o registro prévio, grava agora (como era antes).
    const { data: run } = await admin.from("report_runs").insert({ ...base, ...final }).select("id").single();
    runId = run?.id ?? null;
  }
  return { status: error ? ("failed" as const) : ("sent" as const), error, run_id: runId };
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
      if (settings.report_type === "weekly" && isWeeklyDraftTime(settings, now)) {
        try {
          results.weekly_draft = await draftWeeklyTexts(admin, settings, now, false);
        } catch (e) {
          console.error("team-reports cron rascunho", e);
          results.weekly_draft = { status: "error" };
        }
      }
      const due = settings.enabled && settings.send_hour === p.hour && settings.weekdays.includes(p.weekday);
      if (!due) continue;
      // Mensagem em branco não é "falta configurar": cai no "Pulado" do histórico.
      const problem = missingConfig(settings);
      if (problem && !(settings.report_type === "custom" && !settings.message_text?.trim())) {
        results[settings.report_type] = { status: "not_configured", error: problem };
        continue;
      }
      try {
        // Sem rascunho às 16h (falhou, ou o horário mudou): tenta agora, antes de montar o PDF.
        if (settings.report_type === "weekly") {
          await draftWeeklyTexts(admin, settings, now, true).catch((e) => console.error("team-reports rascunho final", e));
        }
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
  const weeklyTexts = body.mode === "weekly_content" || body.mode === "weekly_phrases";
  if (!weeklyTexts && body.mode !== "preview" && body.mode !== "send") {
    return json({ error: 'Use "mode": "preview" ou "send".' }, 400);
  }
  if (weeklyTexts) body.type = "weekly";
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
    if (weeklyTexts) {
      const { period, report, content } = await loadWeek(admin, settings, now);
      const fromAi = body.mode === "weekly_phrases" && report.projects.length > 0;
      const texts = fromAi ? await writeWeeklyTexts(admin, report.projects) : { ...content, warning: null };
      return json({
        week: period.key,
        label: `${fmtDate(period.labelStart)} a ${fmtDate(period.labelEnd)}`,
        highlights: texts.highlights,
        ai_at: content.ai_at ?? null,
        warning: texts.warning,
        projects: report.projects.map((p) => ({
          id: p.id,
          name: p.name,
          deliveries: p.deliveries,
          phrase: texts.phrases[p.id!] ?? "",
        })),
      });
    }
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
    if (e instanceof AiError) return json({ error: e.message }, 502);
    console.error("team-reports", body, e);
    return json({ error: "Erro ao montar o relatório." }, 500);
  }
});
