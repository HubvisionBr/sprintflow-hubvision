-- Origem das atividades (planejada ou não) e prioridade no topo.
--   1. roadmap_items.plan_origin: 'planned' = veio do planning (com ou sem projeto);
--      'unplanned' = criada depois de finalizar o planning do período; NULL = já existia antes.
--      O banco decide; só o Admin corrige (set_task_plan_origin) e fica registrado.
--   2. O que sai do Backlog sem projeto leva a origem, o planning e a data em que nasceu.
--   3. A tela do Gestor passa a contar o Backlog sem projeto e separa "antes do planning".
--   4. roadmap_items.is_top: acima de tudo no quadro, em Minhas tarefas e na fila do QA.
-- Pode rodar antes do site e mais de uma vez.
-- Rollback: supabase/rollbacks/20270107000000_origem_e_topo_rollback.sql
BEGIN;

-- 1. Colunas ------------------------------------------------------------------------
ALTER TABLE public.roadmap_items
  ADD COLUMN IF NOT EXISTS plan_origin text CHECK (plan_origin IN ('planned', 'unplanned')),
  ADD COLUMN IF NOT EXISTS planning_id uuid REFERENCES public.weekly_plannings(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS plan_set_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS plan_set_at timestamptz,
  ADD COLUMN IF NOT EXISTS is_top boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS roadmap_items_planning_idx ON public.roadmap_items (planning_id) WHERE planning_id IS NOT NULL;

-- O nome começa com "zz" para rodar depois de track_roadmap_item, que calcula added_after_sprint_start.
CREATE OR REPLACE FUNCTION public.track_plan_origin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  sprint_plan uuid;
BEGIN
  IF NEW.sprint_id IS NOT NULL THEN
    SELECT w.id INTO sprint_plan FROM public.weekly_plannings w WHERE w.sprint_id = NEW.sprint_id LIMIT 1;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.plan_set_by := NULL;
    NEW.plan_set_at := NULL;
    NEW.is_top := coalesce(current_setting('sprintflow.top', true), '') = 'on';
    IF coalesce(current_setting('sprintflow.plan_origin', true), '') = 'planned' THEN
      NEW.plan_origin := 'planned';
    ELSIF sprint_plan IS NOT NULL AND NOT NEW.added_after_sprint_start THEN
      NEW.plan_origin := 'planned';
      NEW.planning_id := sprint_plan;
    ELSE
      NEW.planning_id := NULL;
      NEW.plan_origin := CASE WHEN EXISTS (
        SELECT 1 FROM public.weekly_plannings w
         WHERE NEW.created_at >= w.finalized_at
           AND (NEW.created_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN w.week_start AND w.week_end) THEN 'unplanned' END;
    END IF;
  ELSIF coalesce(current_setting('sprintflow.plan_edit', true), '') <> 'on' THEN
    NEW.plan_origin := OLD.plan_origin;
    NEW.plan_set_at := OLD.plan_set_at;
    NEW.is_top := OLD.is_top;
    -- Só viram NULL sozinhos, quando o planning ou a conta é excluída.
    IF NEW.plan_set_by IS DISTINCT FROM OLD.plan_set_by
       AND (NEW.plan_set_by IS NOT NULL OR EXISTS (SELECT 1 FROM public.profiles x WHERE x.id = OLD.plan_set_by)) THEN
      NEW.plan_set_by := OLD.plan_set_by;
    END IF;
    IF NEW.planning_id IS DISTINCT FROM OLD.planning_id
       AND (NEW.planning_id IS NOT NULL OR EXISTS (SELECT 1 FROM public.weekly_plannings x WHERE x.id = OLD.planning_id)) THEN
      NEW.planning_id := OLD.planning_id;
    END IF;
    IF NEW.sprint_id IS DISTINCT FROM OLD.sprint_id AND sprint_plan IS NOT NULL THEN
      IF NEW.planning_id = sprint_plan THEN
        NEW.added_after_sprint_start := false;
      END IF;
      -- Escolhida em um planning: passa a ser planejada.
      IF NOT NEW.added_after_sprint_start THEN
        NEW.plan_origin := 'planned';
        NEW.planning_id := coalesce(NEW.planning_id, sprint_plan);
        NEW.plan_set_by := NULL;
        NEW.plan_set_at := NULL;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.track_plan_origin() FROM PUBLIC, anon, authenticated;

-- O que já existe, uma vez só, sem mexer em updated_at nem no histórico.
DO $mig$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'zz_track_plan_origin_trg' AND tgrelid = 'public.roadmap_items'::regclass) THEN
    ALTER TABLE public.roadmap_items DISABLE TRIGGER USER;
    UPDATE public.roadmap_items r SET plan_origin = 'planned', planning_id = w.id
      FROM public.weekly_plannings w
     WHERE w.sprint_id = r.sprint_id AND NOT r.added_after_sprint_start AND w.status <> 'preparing';
    UPDATE public.roadmap_items r SET plan_origin = 'planned', planning_id = w.id
      FROM public.weekly_plannings w JOIN public.sprints s ON s.id = w.sprint_id
     WHERE r.plan_origin IS NULL AND s.start_snapshot -> 'task_ids' ? r.id::text
       -- A foto da sprint pode ser posterior ao planning: o que nasceu ou entrou depois não conta.
       AND r.created_at <= w.finalized_at
       AND NOT (r.sprint_id IS NOT DISTINCT FROM w.sprint_id AND r.added_after_sprint_start);
    UPDATE public.roadmap_items r SET plan_origin = 'unplanned'
      FROM public.weekly_plannings w
     WHERE r.plan_origin IS NULL AND r.created_at > w.finalized_at
       AND (r.created_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN w.week_start AND w.week_end;
    ALTER TABLE public.roadmap_items ENABLE TRIGGER USER;
    CREATE TRIGGER zz_track_plan_origin_trg BEFORE INSERT OR UPDATE ON public.roadmap_items
      FOR EACH ROW EXECUTE FUNCTION public.track_plan_origin();
  END IF;
END
$mig$;

-- 2. Backlog sem projeto -> projeto ----------------------------------------------------
-- Só as funções do planning marcam a origem; pela tela, o item é sempre "anotado por alguém".
CREATE OR REPLACE FUNCTION public.guard_inbox_origin()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user = 'authenticated' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.source := 'manual';
      NEW.planning_id := NULL;
      NEW.planning_week := NULL;
      NEW.created_at := now();
    ELSE
      NEW.source := OLD.source;
      NEW.planning_id := OLD.planning_id;
      NEW.planning_week := OLD.planning_week;
      NEW.created_at := OLD.created_at;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS inbox_items_origin_guard_trg ON public.inbox_items;
CREATE TRIGGER inbox_items_origin_guard_trg BEFORE INSERT OR UPDATE ON public.inbox_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_inbox_origin();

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
  -- Leva junto a origem e a data em que a atividade nasceu.
  PERFORM set_config('sprintflow.plan_origin', CASE WHEN it.source = 'planning' THEN 'planned' ELSE '' END, true);
  INSERT INTO public.roadmap_items
    (title, description, project_id, assignee_id, estimated_minutes, priority, task_type, status, sprint_id, user_id,
     planning_id, created_at)
  VALUES (btrim(it.title), it.description, _project_id, who, it.estimated_minutes, it.priority, it.task_type,
          'backlog', NULL, auth.uid(), it.planning_id, it.created_at)
  RETURNING id INTO new_task;
  PERFORM set_config('sprintflow.reason', '', true);
  PERFORM set_config('sprintflow.plan_origin', '', true);

  -- Os avisos deste item passam a apontar para a tarefa nova (clicar abre a tarefa).
  UPDATE public.notifications SET roadmap_item_id = new_task WHERE inbox_item_id = _item_id;

  DELETE FROM public.inbox_items WHERE id = _item_id;
  RETURN new_task;
END;
$$;

-- 3. Tela do Gestor -------------------------------------------------------------------
-- origin: 'sprint' = planejada; 'unplanned' = criada depois do planning; 'before' = já existia.
CREATE OR REPLACE FUNCTION public.manager_inbox(_planning_id uuid)
RETURNS TABLE (item_id uuid, planned boolean, origin text, carried boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT i.id, i.source = 'planning',
         CASE WHEN i.source = 'planning' THEN 'sprint' WHEN i.created_at <= w.finalized_at THEN 'before' ELSE 'unplanned' END,
         w.status = 'closed'
    FROM public.weekly_plannings w JOIN public.inbox_items i ON w.status = 'active' OR i.planning_id = w.id
   WHERE w.id = _planning_id AND w.status <> 'preparing'
     -- O que está sendo montado no próximo planning ainda não é desta sprint.
     AND NOT EXISTS (SELECT 1 FROM public.weekly_plannings o WHERE o.id = i.planning_id AND o.status = 'preparing');
$$;
REVOKE ALL ON FUNCTION public.manager_inbox(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.manager_scope(_planning_id uuid)
RETURNS TABLE (item_id uuid, planned boolean, origin text, carried boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH p AS (
    SELECT w.id, w.sprint_id, w.week_start, w.week_end, w.status, w.finalized_at, s.start_snapshot, s.close_snapshot
      FROM public.weekly_plannings w LEFT JOIN public.sprints s ON s.id = w.sprint_id
     WHERE w.id = _planning_id AND w.status <> 'preparing'
  ),
  inside AS (
    SELECT r.id, NOT coalesce(r.added_after_sprint_start, false) OR coalesce(r.planning_id = p.id, false) AS planned, false AS carried
      FROM p JOIN public.roadmap_items r ON r.sprint_id = p.sprint_id
  ),
  -- A sprint fechou sem concluir (foi para a próxima ou para o backlog).
  carried AS (
    SELECT r.id, coalesce(p.start_snapshot -> 'task_ids' ? r.id::text, true) OR coalesce(r.planning_id = p.id, false) AS planned, true AS carried
      FROM p
      CROSS JOIN LATERAL jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(p.close_snapshot -> 'open_task_ids') = 'array'
             THEN p.close_snapshot -> 'open_task_ids' ELSE '[]'::jsonb END) AS x(id)
      JOIN public.roadmap_items r ON r.id::text = x.id
     WHERE p.status = 'closed' AND r.id NOT IN (SELECT i.id FROM inside i)
  ),
  -- Veio deste planning pelo Backlog sem projeto e está em um projeto, fora da sprint.
  moved AS (
    SELECT r.id, true AS planned,
           p.status = 'closed' AND NOT coalesce(r.status = 'done'
             AND (coalesce(r.completed_at, r.updated_at) AT TIME ZONE 'America/Sao_Paulo')::date <= p.week_end, false) AS carried
      FROM p JOIN public.roadmap_items r ON r.planning_id = p.id
     WHERE r.id NOT IN (SELECT i.id FROM inside i) AND r.id NOT IN (SELECT c.id FROM carried c)
  ),
  -- Trabalhada no período em um projeto, sem estar na sprint.
  outside AS (
    SELECT r.id, r.planning_id IS NOT NULL AS planned, false AS carried
      FROM p JOIN public.roadmap_items r ON r.project_id IS NOT NULL
     WHERE r.id NOT IN (SELECT i.id FROM inside i)
       AND r.id NOT IN (SELECT c.id FROM carried c)
       AND r.id NOT IN (SELECT m.id FROM moved m)
       AND NOT EXISTS (SELECT 1 FROM public.weekly_plannings o WHERE o.sprint_id = r.sprint_id)
       AND (CASE
              WHEN r.status = 'done' THEN coalesce(r.completed_at, r.updated_at)
              WHEN r.status IN ('in_progress', 'testing', 'blocked')
                THEN coalesce(r.status_changed_at, r.started_at, r.updated_at)
            END AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p.week_start AND p.week_end
  ),
  -- O que o Admin corrigiu vale mais que a conta.
  final AS (
    SELECT a.id, a.carried, r.created_at,
           CASE WHEN r.plan_set_at IS NOT NULL THEN r.plan_origin = 'planned' ELSE a.planned END AS planned,
           r.plan_set_at IS NOT NULL AS fixed
      FROM (SELECT * FROM inside UNION ALL SELECT * FROM carried UNION ALL SELECT * FROM moved UNION ALL SELECT * FROM outside) a
      JOIN public.roadmap_items r ON r.id = a.id
  )
  SELECT f.id, f.planned,
         CASE WHEN f.planned THEN 'sprint' WHEN NOT f.fixed AND f.created_at <= p.finalized_at THEN 'before' ELSE 'unplanned' END,
         f.carried
    FROM final f CROSS JOIN p;
$$;
REVOKE ALL ON FUNCTION public.manager_scope(uuid) FROM PUBLIC, anon, authenticated;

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
          FROM (SELECT s.item_id, s.planned, s.carried FROM public.manager_scope(w.id) s
                UNION ALL SELECT i.item_id, i.planned, i.carried FROM public.manager_inbox(w.id) i) m
          LEFT JOIN public.roadmap_items r ON r.id = m.item_id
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
               'planned', m.planned, 'origin', m.origin, 'carried', m.carried,
               'created_at', r.created_at, 'is_top', r.is_top, 'plan_set_at', r.plan_set_at,
               'created_by_name', coalesce(nullif(btrim(u.display_name), ''), split_part(u.email, '@', 1)))
             ORDER BY coalesce(r.status_changed_at, r.updated_at) DESC)
        FROM public.manager_scope(w.id) m
        JOIN public.roadmap_items r ON r.id = m.item_id
        LEFT JOIN public.projects pr ON pr.id = r.project_id
        LEFT JOIN public.profiles a ON a.id = r.assignee_id
        LEFT JOIN public.profiles u ON u.id = r.user_id
    ), '[]'::jsonb) || coalesce((
      -- O que saiu do planning e ainda não ganhou projeto.
      SELECT jsonb_agg(jsonb_build_object(
               'id', i.id, 'title', i.title, 'status', 'backlog', 'priority', i.priority, 'kind', NULL,
               'task_number', NULL, 'task_prefix', NULL, 'project_id', NULL, 'project_name', 'Sem projeto',
               'assignee_id', i.assignee_id,
               'assignee_name', coalesce(nullif(btrim(a.display_name), ''), split_part(a.email, '@', 1)),
               'assignee_avatar_url', a.avatar_url,
               'estimated_minutes', i.estimated_minutes, 'actual_minutes', NULL, 'completed_at', NULL,
               'status_changed_at', i.created_at, 'due_date', NULL, 'qa_reject_count', 0,
               'planned', m.planned, 'origin', m.origin, 'carried', m.carried,
               'created_at', i.created_at, 'is_top', false, 'plan_set_at', NULL,
               'created_by_name', coalesce(nullif(btrim(u.display_name), ''), split_part(u.email, '@', 1)))
             ORDER BY i.created_at DESC)
        FROM public.manager_inbox(w.id) m
        JOIN public.inbox_items i ON i.id = m.item_id
        LEFT JOIN public.profiles a ON a.id = i.assignee_id
        LEFT JOIN public.profiles u ON u.id = i.created_by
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
  IF result IS NULL THEN
    SELECT jsonb_build_object('id', i.id, 'description', i.description, 'created_at', i.created_at, 'started_at', NULL,
                              'qa_last_reject_reason', NULL, 'impediment', NULL, 'moves', '[]'::jsonb)
      INTO result FROM public.inbox_items i WHERE i.id = _item_id;
  END IF;
  RETURN result;
END;
$$;

-- 4. Correção do selo e prioridade no topo (só Admin) ------------------------------------
CREATE OR REPLACE FUNCTION public.set_task_plan_origin(_item_id uuid, _planned boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Só o Admin pode corrigir se a atividade foi planejada.' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('sprintflow.plan_edit', 'on', true);
  UPDATE public.roadmap_items
     SET plan_origin = CASE WHEN _planned THEN 'planned' ELSE 'unplanned' END, plan_set_by = auth.uid(), plan_set_at = now()
   WHERE id = _item_id;
  PERFORM set_config('sprintflow.plan_edit', '', true);
END;
$$;
REVOKE ALL ON FUNCTION public.set_task_plan_origin(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_task_plan_origin(uuid, boolean) TO authenticated;

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('impediment_person', 'demand_assigned', 'linked_task', 'impediment_resolved',
                  'planning_week', 'planning_task', 'inbox_assigned',
                  'qa_testing', 'qa_approved', 'qa_rejected', 'task_top'));

CREATE OR REPLACE FUNCTION public.set_task_top(_item_id uuid, _top boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t public.roadmap_items%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Só o Admin pode colocar uma atividade no topo.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO t FROM public.roadmap_items WHERE id = _item_id FOR UPDATE;
  IF NOT FOUND OR t.is_top = _top THEN
    RETURN;
  END IF;
  PERFORM set_config('sprintflow.plan_edit', 'on', true);
  UPDATE public.roadmap_items SET is_top = _top WHERE id = _item_id;
  PERFORM set_config('sprintflow.plan_edit', '', true);
  IF _top AND t.assignee_id IS NOT NULL AND t.assignee_id <> auth.uid() AND t.status <> 'done' THEN
    PERFORM public.notify_person(t.assignee_id, 'task_top', 'Urgente: faça esta primeiro', t.title, t.id, NULL);
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_task_top(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_task_top(uuid, boolean) TO authenticated;

-- list_qa_tasks: a mesma função que está no banco, com is_top e plan_origin.
DO $mig$
DECLARE
  def text := pg_get_functiondef('public.list_qa_tasks()'::regprocedure);
  mark constant text := 't.title, t.status, t.kind,';
BEGIN
  IF position('t.is_top' IN def) = 0 THEN
    IF position(mark IN def) = 0 THEN
      RAISE EXCEPTION 'list_qa_tasks mudou: não achei onde incluir is_top.';
    END IF;
    EXECUTE replace(def, mark, mark || ' t.is_top, t.plan_origin,');
  END IF;
END
$mig$;

COMMIT;

NOTIFY pgrst, 'reload schema';
