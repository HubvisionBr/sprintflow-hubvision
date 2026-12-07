-- ============================================================
-- Bugs: toda atividade passa a ser "Tarefa" ou "Bug"
--
--   1. roadmap_items.kind ('task' | 'bug'). Tudo que já existe fica como Tarefa.
--   2. report_bug(...): registra um bug no projeto certo SEM escolher sprint:
--        * se o projeto está na sprint da semana (planning em andamento) -> entra nela;
--        * senão, se o projeto tem uma sprint própria em andamento hoje -> entra nela;
--        * senão -> fica no backlog do projeto.
--      "Já corrigi" entra como Concluído (com o tempo gasto); "Para corrigir" entra A fazer.
--      Só em projetos de que a pessoa participa (Admin: todos). Projeto de apontamento não.
--   3. list_bugs(): todos os bugs de todos os projetos, só o básico, para qualquer pessoa
--      logada (descrição completa só para quem é do projeto).
--   4. team_week() passa a devolver o "kind" (selo 🐞 na Semana do time).
-- ============================================================

BEGIN;

-- 1. Campo novo ------------------------------------------------------------
ALTER TABLE public.roadmap_items
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'task';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'roadmap_items_kind_check') THEN
    ALTER TABLE public.roadmap_items
      ADD CONSTRAINT roadmap_items_kind_check CHECK (kind IN ('task', 'bug'));
  END IF;
END $$;

COMMENT ON COLUMN public.roadmap_items.kind IS
  '''task'' = tarefa; ''bug'' = correção de erro. Separado de task_type (área técnica BE/FE/DB/N8N).';

CREATE INDEX IF NOT EXISTS roadmap_items_bugs_idx
  ON public.roadmap_items (project_id, created_at DESC) WHERE kind = 'bug';

-- 2. Registrar bug ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.report_bug(
  _project_id uuid,
  _title text,
  _description text,
  _fixed boolean,
  _actual_minutes integer DEFAULT NULL,
  _assignee_id uuid DEFAULT NULL,
  _priority text DEFAULT 'medium',
  _task_type text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
  proj public.projects%ROWTYPE;
  today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  who uuid;
  target uuid;
  where_label text;
  new_id uuid;
  new_number integer;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Entre na plataforma para continuar.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO proj FROM public.projects WHERE id = _project_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Projeto não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF proj.project_type = 'log' THEN
    RAISE EXCEPTION 'Projetos de apontamento não recebem bugs. Escolha o projeto onde o erro aconteceu.' USING ERRCODE = '23514';
  END IF;
  IF NOT public.can_use_project(_project_id, me) THEN
    RAISE EXCEPTION 'Você só pode registrar bugs nos projetos de que participa.' USING ERRCODE = '42501';
  END IF;
  IF char_length(btrim(coalesce(_title, ''))) < 3 OR char_length(btrim(_title)) > 200 THEN
    RAISE EXCEPTION 'Descreva o bug em 3 a 200 letras.' USING ERRCODE = '23514';
  END IF;
  IF coalesce(_priority, '') NOT IN ('low', 'medium', 'high', 'critical') THEN
    RAISE EXCEPTION 'Gravidade inválida.' USING ERRCODE = '22023';
  END IF;
  IF _task_type IS NOT NULL AND _task_type NOT IN ('BE', 'FE', 'DB', 'N8N') THEN
    RAISE EXCEPTION 'Área inválida.' USING ERRCODE = '22023';
  END IF;
  IF _fixed AND coalesce(_actual_minutes, 0) <= 0 THEN
    RAISE EXCEPTION 'Informe quanto tempo levou a correção.' USING ERRCODE = '23514';
  END IF;

  -- Quem corrigiu / vai corrigir: conta ativa. "Já corrigi" sem nome = quem registrou.
  IF _assignee_id IS NOT NULL THEN
    SELECT id INTO who FROM public.profiles WHERE id = _assignee_id AND is_active;
    IF who IS NULL THEN
      RAISE EXCEPTION 'Essa pessoa não está ativa na plataforma.' USING ERRCODE = '23514';
    END IF;
  ELSIF _fixed THEN
    who := me;
  END IF;
  IF who IS NOT NULL AND NOT public.is_project_member(_project_id, who) AND proj.user_id IS DISTINCT FROM who THEN
    INSERT INTO public.project_members (project_id, user_id) VALUES (_project_id, who)
    ON CONFLICT DO NOTHING;
  END IF;

  -- Onde o bug entra: sprint da semana > sprint em andamento do projeto > backlog.
  SELECT s.id, s.title INTO target, where_label
    FROM public.weekly_plannings p
    JOIN public.sprints s ON s.id = p.sprint_id
    JOIN public.sprint_projects sp ON sp.sprint_id = s.id AND sp.project_id = _project_id
   WHERE p.status = 'active'
     AND today BETWEEN p.week_start AND p.week_start + 6
     AND s.status <> 'completed' AND s.finished_at IS NULL
   ORDER BY p.week_start DESC
   LIMIT 1;
  IF target IS NULL THEN
    SELECT s.id, s.title INTO target, where_label
      FROM public.sprints s
      JOIN public.sprint_projects sp ON sp.sprint_id = s.id AND sp.project_id = _project_id
     WHERE s.status <> 'completed' AND s.finished_at IS NULL
       AND s.start_date <= today AND (s.end_date IS NULL OR s.end_date >= today)
     ORDER BY s.start_date DESC
     LIMIT 1;
  END IF;

  PERFORM set_config('sprintflow.reason', 'Bug registrado pelo botão Registrar bug.', true);
  INSERT INTO public.roadmap_items
    (title, description, project_id, sprint_id, assignee_id, priority, task_type, kind,
     status, actual_minutes, user_id)
  VALUES
    (btrim(_title), nullif(btrim(coalesce(_description, '')), ''), _project_id, target, who,
     _priority, _task_type, 'bug',
     CASE WHEN _fixed THEN 'done' ELSE 'backlog' END,
     CASE WHEN _fixed THEN _actual_minutes END, me)
  RETURNING id, task_number INTO new_id, new_number;
  PERFORM set_config('sprintflow.reason', '', true);

  RETURN jsonb_build_object(
    'id', new_id,
    'key', CASE WHEN proj.task_prefix IS NOT NULL AND new_number IS NOT NULL THEN proj.task_prefix || '-' || new_number END,
    'sprint', where_label
  );
END;
$$;

REVOKE ALL ON FUNCTION public.report_bug(uuid, text, text, boolean, integer, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_bug(uuid, text, text, boolean, integer, uuid, text, text) TO authenticated;

-- 3. Lista de bugs para todos ----------------------------------------------
CREATE OR REPLACE FUNCTION public.list_bugs()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
  admin boolean;
BEGIN
  IF me IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;
  admin := public.has_role(me, 'admin');

  RETURN coalesce((
    SELECT jsonb_agg(row_to_json(b)::jsonb ORDER BY b.created_at DESC)
      FROM (
        SELECT t.id, t.task_number, pr.task_prefix, t.title, t.status, t.priority, t.task_type,
               t.project_id, pr.name AS project_name,
               t.assignee_id, pa.email AS assignee_email, pa.display_name AS assignee_display_name,
               pa.avatar_url AS assignee_avatar_url,
               t.user_id AS reporter_id, pu.email AS reporter_email, pu.display_name AS reporter_display_name,
               t.actual_minutes, t.created_at, t.completed_at, s.title AS sprint_title,
               (admin OR pr.user_id = me OR public.is_project_member(t.project_id, me)) AS can_open,
               CASE WHEN admin OR pr.user_id = me OR public.is_project_member(t.project_id, me)
                    THEN t.description END AS description
          FROM public.roadmap_items t
          JOIN public.projects pr ON pr.id = t.project_id
          LEFT JOIN public.profiles pa ON pa.id = t.assignee_id
          LEFT JOIN public.profiles pu ON pu.id = t.user_id
          LEFT JOIN public.sprints s ON s.id = t.sprint_id
         WHERE t.kind = 'bug'
         ORDER BY t.created_at DESC
         LIMIT 1000
      ) b
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.list_bugs() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_bugs() TO authenticated;

-- 4. Semana do time com o "kind" -------------------------------------------
CREATE OR REPLACE FUNCTION public.team_week(_planning_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pl public.weekly_plannings%ROWTYPE;
  me uuid := auth.uid();
  admin boolean;
  today date := public.team_today();
  items jsonb;
BEGIN
  IF me IS NULL THEN
    RETURN NULL;
  END IF;

  IF _planning_id IS NULL THEN
    SELECT * INTO pl FROM public.weekly_plannings
     WHERE today BETWEEN week_start AND week_start + 6
     LIMIT 1;
    IF NOT FOUND THEN
      SELECT * INTO pl FROM public.weekly_plannings
       WHERE status = 'active' AND sprint_id IS NOT NULL
       ORDER BY week_start DESC LIMIT 1;
    END IF;
  ELSE
    SELECT * INTO pl FROM public.weekly_plannings WHERE id = _planning_id;
  END IF;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF pl.status = 'preparing' AND NOT (today BETWEEN pl.week_start AND pl.week_start + 6) THEN
    RETURN NULL;
  END IF;

  admin := public.has_role(me, 'admin');

  WITH src AS (
    SELECT t.id, t.task_number, t.title, t.status, t.priority, t.project_id,
           coalesce(t.assignee_id, t.user_id) AS assignee_id,
           t.estimated_minutes, t.actual_minutes, t.completed_at, t.created_at, true AS is_task, t.kind
      FROM public.roadmap_items t
     WHERE pl.status <> 'preparing' AND pl.sprint_id IS NOT NULL AND t.sprint_id = pl.sprint_id
    UNION ALL
    SELECT coalesce(t.id, d.id), t.task_number, coalesce(t.title, d.title),
           coalesce(t.status, 'backlog'), coalesce(d.priority, t.priority),
           coalesce(d.project_id, t.project_id),
           coalesce(d.assignee_id, t.assignee_id, t.user_id),
           coalesce(d.estimated_minutes, t.estimated_minutes), t.actual_minutes, t.completed_at,
           d.created_at, t.id IS NOT NULL, coalesce(t.kind, 'task')
      FROM public.planning_drafts d
      LEFT JOIN public.roadmap_items t ON t.id = d.task_id
     WHERE pl.status = 'preparing' AND d.planning_id = pl.id AND d.decision = 'include'
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id,
           'task_number', s.task_number,
           'task_prefix', pr.task_prefix,
           'title', s.title,
           'status', s.status,
           'priority', s.priority,
           'kind', s.kind,
           'project_id', s.project_id,
           'project_name', pr.name,
           'assignee_id', s.assignee_id,
           'assignee_email', pe.email,
           'assignee_display_name', pe.display_name,
           'assignee_avatar_url', pe.avatar_url,
           'estimated_minutes', s.estimated_minutes,
           'actual_minutes', s.actual_minutes,
           'completed_at', s.completed_at,
           'can_open', s.is_task AND (admin
                       OR (s.project_id IS NOT NULL AND (public.is_project_member(s.project_id, me) OR pr.user_id = me)))
         ) ORDER BY pr.name NULLS LAST, s.task_number NULLS LAST, s.created_at), '[]'::jsonb)
    INTO items
    FROM src s
    LEFT JOIN public.projects pr ON pr.id = s.project_id
    LEFT JOIN public.profiles pe ON pe.id = s.assignee_id;

  RETURN jsonb_build_object(
    'id', pl.id,
    'week_start', pl.week_start,
    'week_end', pl.week_end,
    'status', pl.status,
    'notes', pl.notes,
    'tasks', items
  );
END;
$$;

REVOKE ALL ON FUNCTION public.team_week(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.team_week(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: tudo como Tarefa por enquanto + as funções novas.
SELECT
  (SELECT count(*) FROM public.roadmap_items WHERE kind = 'task') AS tarefas,
  (SELECT count(*) FROM public.roadmap_items WHERE kind = 'bug') AS bugs,
  (SELECT string_agg(proname, ', ' ORDER BY proname) FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace AND proname IN ('report_bug', 'list_bugs', 'team_week')) AS funcoes;
