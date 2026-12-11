-- ============================================================
-- Semana do time: todo mundo vê o andamento das atividades do planning
--
-- Hoje as tarefas só aparecem para quem é do projeto. Estas duas funções mostram
-- para qualquer pessoa logada SÓ o básico das atividades do planning
-- (código, título, status, responsável, projeto, prioridade e tempos).
-- Descrição, comentários e anexos continuam só para quem é do projeto.
--
-- Sempre a semana de HOJE (horário de Brasília):
--   * planning já finalizado (em andamento/fechado) -> as tarefas da sprint da semana;
--   * planning ainda em preparação -> as atividades que vão entrar (as já existentes com o
--     status real; as novas como "A fazer", ainda sem código).
-- Sem planning na semana de hoje: o planning em andamento mais recente.
-- Não altera nenhum dado.
-- ============================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.team_today()
RETURNS date
LANGUAGE sql
STABLE
AS $$
  SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date;
$$;

-- Semanas que o time pode ver, da mais nova para a mais velha: as em andamento/fechadas e
-- a da semana de hoje mesmo que ainda esteja em preparação.
CREATE OR REPLACE FUNCTION public.team_weeks()
RETURNS TABLE (id uuid, week_start date, week_end date, status text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.week_start, p.week_end, p.status
    FROM public.weekly_plannings p
   WHERE auth.uid() IS NOT NULL
     AND (
       (p.status IN ('active', 'closed') AND p.sprint_id IS NOT NULL)
       OR (p.status = 'preparing' AND public.team_today() BETWEEN p.week_start AND p.week_start + 6)
     )
   ORDER BY p.week_start DESC
   LIMIT 26;
$$;

REVOKE ALL ON FUNCTION public.team_weeks() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.team_weeks() TO authenticated;

-- Atividades de uma semana (sem _planning_id: a semana de hoje).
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
  -- Planning em preparação só aparece se for o da semana de hoje.
  IF pl.status = 'preparing' AND NOT (today BETWEEN pl.week_start AND pl.week_start + 6) THEN
    RETURN NULL;
  END IF;

  admin := public.has_role(me, 'admin');

  WITH src AS (
    -- Planning finalizado: as tarefas da sprint da semana.
    SELECT t.id, t.task_number, t.title, t.status, t.priority, t.project_id,
           coalesce(t.assignee_id, t.user_id) AS assignee_id,
           t.estimated_minutes, t.actual_minutes, t.completed_at, t.created_at, true AS is_task
      FROM public.roadmap_items t
     WHERE pl.status <> 'preparing' AND pl.sprint_id IS NOT NULL AND t.sprint_id = pl.sprint_id
    UNION ALL
    -- Em preparação: as atividades que vão entrar. Tarefa que já existe vem com o status real.
    SELECT coalesce(t.id, d.id), t.task_number, coalesce(t.title, d.title),
           coalesce(t.status, 'backlog'), coalesce(d.priority, t.priority),
           coalesce(d.project_id, t.project_id),
           coalesce(d.assignee_id, t.assignee_id, t.user_id),
           coalesce(d.estimated_minutes, t.estimated_minutes), t.actual_minutes, t.completed_at,
           d.created_at, t.id IS NOT NULL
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

-- Conferência: deve mostrar as três funções.
SELECT proname AS funcao_criada
  FROM pg_proc
 WHERE pronamespace = 'public'::regnamespace AND proname IN ('team_today', 'team_weeks', 'team_week');
