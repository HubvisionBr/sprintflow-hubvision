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
 *       "difficulty_level": "easy" | "medium" | "hard",
 *       "estimated_hours": number,
 *       "actual_hours": number,       // obrigatório se status = "done"
 *       "assignee_email": "..."       // opcional
 *     }
 *   ]
 * }
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "x-api-key, content-type",
};

const VALID_STATUS = ["backlog", "in_progress", "testing", "done"];
const VALID_PRIORITY = ["low", "medium", "high", "critical"];
const VALID_TASK_TYPE = ["BE", "FE", "DB", "N8N"];
const VALID_DIFFICULTY = ["easy", "medium", "hard"];

type TaskInput = {
  title?: string;
  description?: string;
  status?: string;
  priority?: string;
  task_type?: string;
  difficulty_level?: string;
  estimated_hours?: number;
  actual_hours?: number;
  assignee_email?: string;
};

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
    .select("id, name")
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

  // Resolve sprint (opcional) pelo nome, dentro do projeto resolvido.
  let resolvedSprint: { id: string; title: string } | null = null;
  if (sprint) {
    const { data: sprintMatches, error: sprintErr } = await admin
      .from("sprints")
      .select("id, title")
      .eq("project_id", resolvedProject.id)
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

  const results: Array<
    | { title: string; result: "created"; id: string }
    | { title: string; result: "error"; error: string }
  > = [];

  for (const task of tasks) {
    const title = (task.title ?? "").trim();
    if (!title) {
      results.push({ title: "(sem título)", result: "error", error: "Título é obrigatório." });
      continue;
    }

    const status = task.status && VALID_STATUS.includes(task.status) ? task.status : "backlog";
    const priority = task.priority && VALID_PRIORITY.includes(task.priority) ? task.priority : "medium";
    const task_type = task.task_type && VALID_TASK_TYPE.includes(task.task_type) ? task.task_type : null;
    const difficulty_level =
      task.difficulty_level && VALID_DIFFICULTY.includes(task.difficulty_level) ? task.difficulty_level : null;

    if (status === "done" && (task.actual_hours == null || task.actual_hours <= 0)) {
      results.push({
        title,
        result: "error",
        error: 'Tarefas com status "done" precisam de "actual_hours" (número maior que 0).',
      });
      continue;
    }

    const assignee_id = await resolveAssignee(task.assignee_email);

    const { data: inserted, error: insertErr } = await admin
      .from("roadmap_items")
      .insert({
        title,
        description: task.description ?? null,
        status,
        priority,
        task_type,
        difficulty_level,
        estimated_hours: task.estimated_hours ?? null,
        actual_hours: task.actual_hours ?? null,
        project_id: resolvedProject.id,
        sprint_id: resolvedSprint?.id ?? null,
        user_id: authorProfile.id,
        assignee_id,
      })
      .select("id")
      .single();

    if (insertErr) {
      results.push({ title, result: "error", error: insertErr.message });
      continue;
    }

    results.push({ title, result: "created", id: inserted.id });
  }

  const created = results.filter((r) => r.result === "created").length;

  return json({
    project: { id: resolvedProject.id, name: resolvedProject.name },
    sprint: resolvedSprint ? { id: resolvedSprint.id, title: resolvedSprint.title } : null,
    created,
    failed: results.length - created,
    results,
  });
});
