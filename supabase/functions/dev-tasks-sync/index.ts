import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * Endpoint "remoto" para devs/agentes de IA criarem tarefas em lote no SprintFlow
 * (ex: ao final de uma sessão de desenvolvimento, listando o que foi feito/planejado).
 *
 * Autenticação: header `x-api-key` com o secret compartilhado do time
 * (variável de ambiente DEV_TASKS_SYNC_SECRET). Não usa o JWT do Supabase Auth,
 * por isso `verify_jwt = false` para esta função em supabase/config.toml.
 *
 * Body esperado:
 * {
 *   "project": "Nome do projeto",
 *   "sprint": "Nome da sprint" | opcional,
 *   "author_email": "dev@empresa.com",
 *   "tasks": [
 *     {
 *       "title": "...",
 *       "description": "...",
 *       "status": "backlog" | "in_progress" | "testing" | "done",
 *       "priority": "low" | "medium" | "high" | "critical",
 *       "task_type": "BE" | "FE" | "DB" | "N8N",
 *       "kind": "task" | "bug",       // opcional; "bug" = correção de erro (padrão "task")
 *       "difficulty_level": "easy" | "medium" | "hard",
 *       "estimated_minutes": number,  // minutos inteiros (preferido)
 *       "actual_minutes": number,     // minutos inteiros; em "testing" e "done", dispensável se
 *                                     // a tarefa passou por "in_progress" (o relógio preenche)
 *       "estimated_hours": number,    // ainda aceito (formato antigo)
 *       "actual_hours": number,       // ainda aceito (formato antigo)
 *       "assignee_email": "...",      // opcional
 *       "qa_brief": {                 // obrigatório ao passar para "testing" (mín. 10 letras cada)
 *         "what": "o que foi feito",
 *         "where": "onde testar (tela, relatório ou link)",
 *         "steps": "passo a passo e o que deve acontecer",
 *         "attention": "o que merece atenção",
 *         "fixed": "o que foi corrigido (no lugar de attention, se já foi reprovada)"
 *       }
 *     }
 *   ]
 * }
 *
 * Upsert por título: se já existir uma tarefa com o mesmo título (case-insensitive)
 * nesse projeto, ela é ATUALIZADA em vez de duplicada — só os campos presentes no
 * payload são alterados; campos omitidos mantêm o valor que já estava salvo.
 *
 * Tempo: o app trabalha em minutos. Quem manda *_minutes grava os minutos; quem ainda
 * manda *_hours continua funcionando exatamente como antes. O gatilho do banco
 * (roadmap_item_sync_minutes_trg) mantém minutos e horas sempre iguais. Se vierem os dois,
 * valem os minutos.
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "x-api-key, content-type",
};

const VALID_STATUS = ["backlog", "in_progress", "testing", "done"];
const VALID_PRIORITY = ["low", "medium", "high", "critical"];
const VALID_TASK_TYPE = ["BE", "FE", "DB", "N8N"];
const VALID_DIFFICULTY = ["easy", "medium", "hard"];
const VALID_KIND = ["task", "bug"];

type TaskInput = {
  title?: string;
  description?: string;
  status?: string;
  priority?: string;
  task_type?: string;
  kind?: string;
  difficulty_level?: string;
  estimated_hours?: number;
  actual_hours?: number;
  estimated_minutes?: number;
  actual_minutes?: number;
  assignee_email?: string;
  qa_brief?: Record<string, unknown>;
};

const BRIEF_KEYS = ["what", "where", "steps", "attention", "fixed"];

/** Respostas para o QA: só os campos conhecidos, em texto. undefined = não veio. */
function briefField(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const entries = BRIEF_KEYS.filter((k) => typeof raw[k] === "string").map((k) => [k, (raw[k] as string).trim().slice(0, 2000)]);
  return entries.length ? Object.fromEntries(entries) : undefined;
}

/** Minutos inteiros válidos (>= 0) ou undefined se não veio / não é número. */
function minutesField(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return undefined;
  return Math.round(value);
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Use POST." }, 405);
  }

  const expectedSecret = Deno.env.get("DEV_TASKS_SYNC_SECRET");
  const providedSecret = req.headers.get("x-api-key");
  if (!expectedSecret || !providedSecret || providedSecret !== expectedSecret) {
    return json({ error: "Não autorizado." }, 401);
  }

  let body: {
    project?: string;
    sprint?: string;
    author_email?: string;
    tasks?: TaskInput[];
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "JSON inválido no corpo da requisição." }, 400);
  }

  const { project, sprint, author_email, tasks } = body;

  if (!project || typeof project !== "string") {
    return json({ error: "Informe \"project\" (nome do projeto)." }, 400);
  }
  if (!author_email || typeof author_email !== "string") {
    return json({ error: "Informe \"author_email\" (e-mail do dev responsável)." }, 400);
  }
  if (!Array.isArray(tasks) || tasks.length === 0) {
    return json({ error: "Informe \"tasks\" como uma lista não vazia." }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supabaseUrl, serviceRoleKey);

  // Resolve autor pelo e-mail (obrigatório: user_id de roadmap_items não aceita nulo).
  const { data: authorProfile, error: authorErr } = await admin
    .from("profiles")
    .select("id, email")
    .ilike("email", author_email)
    .maybeSingle();
  if (authorErr) return json({ error: "Erro ao buscar author_email." }, 500);
  if (!authorProfile) {
    return json(
      { error: `Nenhum usuário encontrado com o e-mail "${author_email}". Ele precisa ter feito login no SprintFlow pelo menos uma vez.` },
      404
    );
  }

  // Resolve projeto pelo nome (case-insensitive; erro se ambíguo ou não encontrado).
  const { data: projectMatches, error: projectErr } = await admin
    .from("projects")
    // "*": traz task_prefix (chave PC-12) quando a migration da Onda 1 já rodou.
    .select("*")
    .ilike("name", project);
  if (projectErr) return json({ error: "Erro ao buscar o projeto." }, 500);
  if (!projectMatches || projectMatches.length === 0) {
    return json({ error: `Nenhum projeto encontrado com o nome "${project}".` }, 404);
  }
  if (projectMatches.length > 1) {
    return json(
      {
        error: `Mais de um projeto encontrado com o nome "${project}". Use um nome mais específico.`,
        matches: projectMatches.map((p) => ({ id: p.id, name: p.name })),
      },
      409
    );
  }
  const resolvedProject = projectMatches[0];

  // Resolve sprint (opcional) pelo nome, entre as sprints de que o projeto participa
  // (inclusive as da equipe, com vários projetos).
  let resolvedSprint: { id: string; title: string } | null = null;
  if (sprint) {
    const { data: sprintMatches, error: sprintErr } = await admin
      .from("sprints")
      .select("id, title, sprint_projects!inner(project_id)")
      .eq("sprint_projects.project_id", resolvedProject.id)
      .ilike("title", sprint);
    if (sprintErr) return json({ error: "Erro ao buscar a sprint." }, 500);
    if (!sprintMatches || sprintMatches.length === 0) {
      return json({ error: `Nenhuma sprint encontrada com o nome "${sprint}" no projeto "${resolvedProject.name}".` }, 404);
    }
    if (sprintMatches.length > 1) {
      return json(
        {
          error: `Mais de uma sprint encontrada com o nome "${sprint}" nesse projeto. Use um nome mais específico.`,
          matches: sprintMatches.map((s) => ({ id: s.id, title: s.title })),
        },
        409
      );
    }
    resolvedSprint = sprintMatches[0];
  }

  // Cache de e-mail -> id de responsável, para não repetir consultas.
  const assigneeCache = new Map<string, string | null>();
  async function resolveAssignee(email?: string): Promise<string | null> {
    if (!email) return null;
    const key = email.toLowerCase();
    if (assigneeCache.has(key)) return assigneeCache.get(key)!;
    const { data } = await admin.from("profiles").select("id").ilike("email", email).maybeSingle();
    const id = data?.id ?? null;
    assigneeCache.set(key, id);
    return id;
  }

  function normalize<T extends string>(value: string | undefined, validSet: readonly T[]): T | undefined {
    return value !== undefined && (validSet as readonly string[]).includes(value) ? (value as T) : undefined;
  }

  const results: Array<
    | { title: string; result: "created"; id: string; key: string | null }
    | { title: string; result: "updated"; id: string; key: string | null }
    | { title: string; result: "error"; error: string }
  > = [];

  // Chave legível (PC-12) devolvida para o agente citar no commit/branch.
  const prefix = (resolvedProject as { task_prefix?: string | null }).task_prefix ?? null;
  const keyOf = (n: number | null | undefined) => (prefix && n ? `${prefix}-${n}` : null);

  for (const task of tasks) {
    const title = (task.title ?? "").trim();
    if (!title) {
      results.push({ title: "(sem título)", result: "error", error: "Título é obrigatório." });
      continue;
    }

    // Upsert por título: mesma tarefa (mesmo projeto) se já existir uma com esse título.
    const { data: existing, error: findErr } = await admin
      .from("roadmap_items")
      .select("*")
      .eq("project_id", resolvedProject.id)
      .ilike("title", title)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (findErr) {
      results.push({ title, result: "error", error: "Erro ao verificar tarefa existente." });
      continue;
    }

    const statusNorm = normalize(task.status, VALID_STATUS);
    const priorityNorm = normalize(task.priority, VALID_PRIORITY);
    const taskTypeNorm = normalize(task.task_type, VALID_TASK_TYPE);
    const difficultyNorm = normalize(task.difficulty_level, VALID_DIFFICULTY);
    const kindNorm = normalize(task.kind, VALID_KIND);

    const effectiveStatus = statusNorm ?? existing?.status ?? "backlog";
    const transitioningToDone = effectiveStatus === "done" && existing?.status !== "done";

    const actualMinutes = minutesField(task.actual_minutes);
    const estimatedMinutes = minutesField(task.estimated_minutes);
    const qaBrief = briefField(task.qa_brief);
    const hasSpentTime = (actualMinutes ?? 0) > 0 || (task.actual_hours != null && task.actual_hours > 0);

    // Tarefa que já existe e passou por "in_progress": o relógio do banco preenche os minutos.
    // Sem relógio e sem minutos, é o banco que recusa.
    if (transitioningToDone && !hasSpentTime && !existing) {
      results.push({
        title,
        result: "error",
        error: 'Tarefas com status "done" precisam de "actual_minutes" (minutos gastos, maior que 0).',
      });
      continue;
    }

    const assignee_id =
      task.assignee_email !== undefined ? await resolveAssignee(task.assignee_email) : undefined;

    if (existing) {
      // Atualiza só os campos presentes no payload; o resto mantém o valor já salvo.
      const patch: Record<string, unknown> = {};
      if (task.description !== undefined) patch.description = task.description;
      if (statusNorm !== undefined) patch.status = statusNorm;
      if (priorityNorm !== undefined) patch.priority = priorityNorm;
      if (taskTypeNorm !== undefined) patch.task_type = taskTypeNorm;
      if (kindNorm !== undefined) patch.kind = kindNorm;
      if (difficultyNorm !== undefined) patch.difficulty_level = difficultyNorm;
      if (estimatedMinutes !== undefined) patch.estimated_minutes = estimatedMinutes;
      else if (task.estimated_hours !== undefined) patch.estimated_hours = task.estimated_hours;
      if (actualMinutes !== undefined) patch.actual_minutes = actualMinutes;
      else if (task.actual_hours !== undefined) patch.actual_hours = task.actual_hours;
      if (qaBrief) patch.qa_brief = qaBrief;
      if (resolvedSprint) patch.sprint_id = resolvedSprint.id;
      if (assignee_id !== undefined) patch.assignee_id = assignee_id;

      const { error: updateErr } = await admin.from("roadmap_items").update(patch).eq("id", existing.id);
      if (updateErr) {
        results.push({ title, result: "error", error: updateErr.message });
        continue;
      }
      // Avisou de novo que está fazendo (ex.: outro dia, voltou do teste): o relógio volta a contar.
      if (statusNorm === "in_progress" && existing.status === "in_progress") {
        const { error: clockErr } = await admin.rpc("set_task_clock", { _item_id: existing.id, _run: true });
        if (clockErr) console.error("set_task_clock", clockErr.message);
      }
      results.push({ title, result: "updated", id: existing.id, key: keyOf(existing.task_number) });
    } else {
      const { data: inserted, error: insertErr } = await admin
        .from("roadmap_items")
        .insert({
          title,
          description: task.description ?? null,
          status: statusNorm ?? "backlog",
          priority: priorityNorm ?? "medium",
          task_type: taskTypeNorm ?? null,
          ...(kindNorm !== undefined ? { kind: kindNorm } : {}),
          difficulty_level: difficultyNorm ?? null,
          // Minutos quando vierem; senão as horas, como antes. O gatilho preenche o outro lado.
          ...(estimatedMinutes !== undefined
            ? { estimated_minutes: estimatedMinutes }
            : { estimated_hours: task.estimated_hours ?? null }),
          ...(actualMinutes !== undefined
            ? { actual_minutes: actualMinutes }
            : { actual_hours: task.actual_hours ?? null }),
          project_id: resolvedProject.id,
          sprint_id: resolvedSprint?.id ?? null,
          user_id: authorProfile.id,
          assignee_id: assignee_id ?? null,
          ...(qaBrief ? { qa_brief: qaBrief } : {}),
        })
        .select("*")
        .single();

      if (insertErr) {
        results.push({ title, result: "error", error: insertErr.message });
        continue;
      }
      results.push({ title, result: "created", id: inserted.id, key: keyOf(inserted.task_number) });
    }
  }

  const created = results.filter((r) => r.result === "created").length;
  const updated = results.filter((r) => r.result === "updated").length;

  return json({
    project: { id: resolvedProject.id, name: resolvedProject.name },
    sprint: resolvedSprint ? { id: resolvedSprint.id, title: resolvedSprint.title } : null,
    created,
    updated,
    failed: results.length - created - updated,
    results,
  });
});
