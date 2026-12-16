-- Volta às funções de 20270106000000_gestor.sql e de 20270105000000. As colunas saem por último.
BEGIN;
DROP TRIGGER IF EXISTS zz_track_plan_origin_trg ON public.roadmap_items;
DROP FUNCTION IF EXISTS public.track_plan_origin();
DROP TRIGGER IF EXISTS inbox_items_origin_guard_trg ON public.inbox_items;
DROP FUNCTION IF EXISTS public.guard_inbox_origin();
DROP FUNCTION IF EXISTS public.set_task_plan_origin(uuid, boolean);
DROP FUNCTION IF EXISTS public.set_task_top(uuid, boolean);
CREATE OR REPLACE FUNCTION public.manager_scope(_planning_id uuid)
RETURNS TABLE (item_id uuid, planned boolean, origin text, carried boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH p AS (
    SELECT w.id, w.sprint_id, w.week_start, w.week_end, w.status, s.start_snapshot, s.close_snapshot
      FROM public.weekly_plannings w LEFT JOIN public.sprints s ON s.id = w.sprint_id
     WHERE w.id = _planning_id AND w.status <> 'preparing'
  ),
  inside AS (
    SELECT r.id, NOT coalesce(r.added_after_sprint_start, false) AS planned
      FROM p JOIN public.roadmap_items r ON r.sprint_id = p.sprint_id
  ),
  carried AS (
    SELECT r.id, coalesce(p.start_snapshot -> 'task_ids' ? r.id::text, true) AS planned
      FROM p
      CROSS JOIN LATERAL jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(p.close_snapshot -> 'open_task_ids') = 'array'
             THEN p.close_snapshot -> 'open_task_ids' ELSE '[]'::jsonb END) AS x(id)
      JOIN public.roadmap_items r ON r.id::text = x.id
     WHERE p.status = 'closed' AND r.id NOT IN (SELECT i.id FROM inside i)
  ),
  outside AS (
    SELECT r.id
      FROM p JOIN public.roadmap_items r ON r.project_id IS NOT NULL
     WHERE r.id NOT IN (SELECT i.id FROM inside i)
       AND r.id NOT IN (SELECT c.id FROM carried c)
       AND NOT EXISTS (SELECT 1 FROM public.weekly_plannings o WHERE o.sprint_id = r.sprint_id)
       AND (CASE
              WHEN r.status = 'done' THEN coalesce(r.completed_at, r.updated_at)
              WHEN r.status IN ('in_progress', 'testing', 'blocked')
                THEN coalesce(r.status_changed_at, r.started_at, r.updated_at)
            END AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p.week_start AND p.week_end
  )
  SELECT id, planned, CASE WHEN planned THEN 'sprint' ELSE 'late' END, false FROM inside
  UNION ALL SELECT id, planned, CASE WHEN planned THEN 'sprint' ELSE 'late' END, true FROM carried
  UNION ALL SELECT id, false, 'outside', false FROM outside;
$$;

CREATE OR REPLACE FUNCTION public.manager_sprints()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.assert_manager();
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'id', w.id, 'number', w.sprint_number, 'week_start', w.week_start, 'week_end', w.week_end,
             'status', w.status, 'total', c.total, 'done', c.done) ORDER BY w.week_start DESC)
      FROM public.weekly_plannings w
      CROSS JOIN LATERAL (
        SELECT count(*) FILTER (WHERE m.planned) AS total,
               count(*) FILTER (WHERE m.planned AND NOT m.carried AND r.status = 'done') AS done
          FROM public.manager_scope(w.id) m JOIN public.roadmap_items r ON r.id = m.item_id
      ) c
     WHERE w.status <> 'preparing'
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.manager_sprint(_planning_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb;
BEGIN
  PERFORM public.assert_manager();
  SELECT jsonb_build_object(
    'id', w.id, 'number', w.sprint_number, 'week_start', w.week_start, 'week_end', w.week_end,
    'status', w.status, 'days_off_dates', to_jsonb(w.days_off_dates), 'goal', s.goal,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', r.id, 'title', r.title, 'status', r.status, 'priority', r.priority, 'kind', r.kind,
               'task_number', r.task_number, 'task_prefix', pr.task_prefix,
               'project_id', r.project_id, 'project_name', coalesce(pr.name, 'Sem projeto'),
               'assignee_id', r.assignee_id,
               'assignee_name', coalesce(nullif(btrim(a.display_name), ''), split_part(a.email, '@', 1)),
               'assignee_avatar_url', a.avatar_url,
               'estimated_minutes', r.estimated_minutes, 'actual_minutes', r.actual_minutes,
               'completed_at', CASE WHEN r.status = 'done' THEN coalesce(r.completed_at, r.updated_at) END,
               'status_changed_at', coalesce(r.status_changed_at, r.updated_at),
               'due_date', r.due_date, 'qa_reject_count', r.qa_reject_count,
               'planned', m.planned, 'origin', m.origin, 'carried', m.carried)
             ORDER BY coalesce(r.status_changed_at, r.updated_at) DESC)
        FROM public.manager_scope(w.id) m
        JOIN public.roadmap_items r ON r.id = m.item_id
        LEFT JOIN public.projects pr ON pr.id = r.project_id
        LEFT JOIN public.profiles a ON a.id = r.assignee_id
    ), '[]'::jsonb),
    'people', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', p.id, 'work_minutes_per_day', p.work_minutes_per_day, 'work_days', to_jsonb(p.work_days),
               'available_minutes', c.available_minutes))
        FROM public.profiles p
        LEFT JOIN public.planning_capacity c ON c.planning_id = w.id AND c.user_id = p.id
       WHERE p.is_active AND coalesce(p.email, '') NOT ILIKE 'old\_%'
         AND NOT EXISTS (SELECT 1 FROM public.manager_access g WHERE g.user_id = p.id AND g.kind = 'manager')
    ), '[]'::jsonb)
  ) INTO result
  FROM public.weekly_plannings w LEFT JOIN public.sprints s ON s.id = w.sprint_id
  WHERE w.id = _planning_id AND w.status <> 'preparing';
  IF result IS NULL THEN
    RAISE EXCEPTION 'Sprint não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.manager_task(_item_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb;
BEGIN
  PERFORM public.assert_manager();
  SELECT jsonb_build_object(
    'id', r.id, 'description', r.description, 'created_at', r.created_at, 'started_at', r.started_at,
    'qa_last_reject_reason', r.qa_last_reject_reason,
    'impediment', (SELECT i.justification FROM public.task_impediments i
                    WHERE i.roadmap_item_id = r.id AND i.resolved_at IS NULL ORDER BY i.created_at DESC LIMIT 1),
    'moves', coalesce((
      SELECT jsonb_agg(jsonb_build_object('to', x.to_value, 'at', x.created_at, 'by', x.who) ORDER BY x.created_at DESC)
        FROM (SELECT a.to_value, a.created_at,
                     coalesce(nullif(btrim(p.display_name), ''), split_part(p.email, '@', 1)) AS who
                FROM public.roadmap_item_activity a LEFT JOIN public.profiles p ON p.id = a.user_id
               WHERE a.roadmap_item_id = r.id AND a.action = 'status_change'
               ORDER BY a.created_at DESC LIMIT 20) x
    ), '[]'::jsonb)
  ) INTO result
  FROM public.roadmap_items r WHERE r.id = _item_id AND r.project_id IS NOT NULL;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.move_inbox_item_to_project(_item_id uuid, _project_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  it public.inbox_items%ROWTYPE;
  who uuid;
  new_task uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Entre na plataforma para continuar.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO it FROM public.inbox_items WHERE id = _item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este item já saiu do Backlog sem projeto.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = _project_id) THEN
    RAISE EXCEPTION 'Projeto não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.can_use_project(_project_id, auth.uid()) THEN
    RAISE EXCEPTION 'Você só pode mandar para projetos de que participa.' USING ERRCODE = '42501';
  END IF;

  -- Responsável só se a conta estiver ativa; se não é do projeto, entra na equipe.
  SELECT id INTO who FROM public.profiles WHERE id = it.assignee_id AND is_active;
  -- No espaço do time, o que ainda não tem responsável fica com quem puxou.
  IF who IS NULL AND public.is_shared_project(_project_id) THEN
    who := auth.uid();
  END IF;
  IF who IS NOT NULL AND NOT public.is_project_member(_project_id, who) THEN
    INSERT INTO public.project_members (project_id, user_id) VALUES (_project_id, who)
    ON CONFLICT DO NOTHING;
  END IF;

  PERFORM set_config('sprintflow.reason', 'Veio do Backlog sem projeto.', true);
  INSERT INTO public.roadmap_items
    (title, description, project_id, assignee_id, estimated_minutes, priority, task_type, status, sprint_id, user_id)
  VALUES (btrim(it.title), it.description, _project_id, who, it.estimated_minutes, it.priority, it.task_type,
          'backlog', NULL, auth.uid())
  RETURNING id INTO new_task;
  PERFORM set_config('sprintflow.reason', '', true);

  -- Os avisos deste item passam a apontar para a tarefa nova (clicar abre a tarefa).
  UPDATE public.notifications SET roadmap_item_id = new_task WHERE inbox_item_id = _item_id;

  DELETE FROM public.inbox_items WHERE id = _item_id;
  RETURN new_task;
END;
$$;

DROP FUNCTION IF EXISTS public.manager_inbox(uuid);
DO $mig$
BEGIN
  EXECUTE replace(pg_get_functiondef('public.list_qa_tasks()'::regprocedure), ' t.is_top, t.plan_origin,', '');
END
$mig$;
ALTER TABLE public.roadmap_items
  DROP COLUMN IF EXISTS plan_origin, DROP COLUMN IF EXISTS planning_id, DROP COLUMN IF EXISTS plan_set_by,
  DROP COLUMN IF EXISTS plan_set_at, DROP COLUMN IF EXISTS is_top;
COMMIT;
NOTIFY pgrst, 'reload schema';
