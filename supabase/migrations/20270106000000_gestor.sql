-- Tela do Gestor (só leitura), número das sprints do planning e datas mais fáceis de editar.
--   1. manager_access: quem abre a tela do Gestor. 'manager' = o gestor; 'support' = quem dá
--      suporte e também vê. Ninguém lê nem grava a tabela pelo site.
--   2. weekly_plannings.sprint_number: Sprint 1, 2, 3... dado ao finalizar o planning. O que
--      está em andamento hoje vira a Sprint 1; os já fechados ficam sem número.
--   3. manager_sprints / manager_sprint / manager_task: só leitura, recusam quem não tem acesso.
--      Nenhuma política (RLS) existente muda; entram só travas novas (item 6) para o gestor,
--      que não cria, não edita e não apaga projetos, sprints, atividades, comentários e anexos.
--   4. set_planning_dates ganha _adjust_neighbors: encurta o planning vizinho que cruza.
-- As contas são liberadas à parte (docs/DOCUMENTACAO.md, "Gestor"). Pode rodar mais de uma vez.
-- Rollback: supabase/rollbacks/20270106000000_gestor_rollback.sql
BEGIN;

-- 1. Acesso ------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.manager_access (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'manager' CHECK (kind IN ('manager', 'support')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.manager_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.manager_access FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.my_manager_access()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT m.kind FROM public.manager_access m
    JOIN public.profiles p ON p.id = m.user_id AND p.is_active
   WHERE m.user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.my_manager_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_manager_access() TO authenticated;

CREATE OR REPLACE FUNCTION public.assert_manager()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.my_manager_access() IS NULL THEN
    RAISE EXCEPTION 'Esta tela é só do gestor.' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.assert_manager() FROM PUBLIC, anon, authenticated;

-- 2. Número da sprint --------------------------------------------------------------
ALTER TABLE public.weekly_plannings ADD COLUMN IF NOT EXISTS sprint_number integer;
CREATE UNIQUE INDEX IF NOT EXISTS weekly_plannings_sprint_number_idx
  ON public.weekly_plannings (sprint_number) WHERE sprint_number IS NOT NULL;

UPDATE public.weekly_plannings w
   SET sprint_number = n.num
  FROM (SELECT id, row_number() OVER (ORDER BY week_start) AS num
          FROM public.weekly_plannings WHERE status = 'active') n
 WHERE w.id = n.id AND NOT EXISTS (SELECT 1 FROM public.weekly_plannings WHERE sprint_number IS NOT NULL);

CREATE OR REPLACE FUNCTION public.number_planning_sprint()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'active' AND NEW.sprint_number IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('sprintflow.weekly_plannings.number'));
    SELECT coalesce(max(sprint_number), 0) + 1 INTO NEW.sprint_number FROM public.weekly_plannings;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.number_planning_sprint() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS weekly_plannings_number_trg ON public.weekly_plannings;
CREATE TRIGGER weekly_plannings_number_trg
  BEFORE INSERT OR UPDATE OF status ON public.weekly_plannings
  FOR EACH ROW EXECUTE FUNCTION public.number_planning_sprint();

-- 3. O que faz parte de uma sprint (uso interno) --------------------------------------
--   sprint  = planejada no planning
--   late    = entrou na sprint depois do planning
--   outside = trabalhada no período em um projeto, sem estar na sprint
--   carried = a sprint fechou sem concluir (foi para a próxima ou para o backlog)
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
REVOKE ALL ON FUNCTION public.manager_scope(uuid) FROM PUBLIC, anon, authenticated;

-- 4. Leituras do Gestor ---------------------------------------------------------------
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
REVOKE ALL ON FUNCTION public.manager_sprints() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_sprints() TO authenticated;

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
REVOKE ALL ON FUNCTION public.manager_sprint(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_sprint(uuid) TO authenticated;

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
REVOKE ALL ON FUNCTION public.manager_task(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_task(uuid) TO authenticated;

-- 5. Editar datas ajustando o vizinho -------------------------------------------------
-- Igual à versão de 20261226000000_planning_datas, mais _adjust_neighbors: o planning que
-- cruza termina na véspera (ou começa no dia seguinte). A sprint de um planning já fechado
-- não muda, para não mexer em prazos e pontos passados. O site antigo segue funcionando.
DROP FUNCTION IF EXISTS public.set_planning_dates(uuid, date, date);

CREATE OR REPLACE FUNCTION public.set_planning_dates(
  _planning_id uuid, _start date, _end date, _adjust_neighbors boolean DEFAULT false
)
RETURNS public.weekly_plannings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.weekly_plannings%ROWTYPE;
  o public.weekly_plannings%ROWTYPE;
  o_start date;
  o_end date;
  old_label text;
  new_label text;
  old_next uuid;
  new_next uuid;
BEGIN
  PERFORM public.assert_admin();
  SELECT * INTO p FROM public.weekly_plannings WHERE id = _planning_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Planning não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF _start IS NULL OR _end IS NULL THEN
    RAISE EXCEPTION 'Informe o início e o fim do planning.' USING ERRCODE = '23514';
  END IF;
  IF _end < _start THEN
    RAISE EXCEPTION 'O fim do planning não pode ser antes do início.' USING ERRCODE = '23514';
  END IF;
  IF _end - _start > 41 THEN
    RAISE EXCEPTION 'Um planning dura no máximo 6 semanas.' USING ERRCODE = '23514';
  END IF;
  IF _start = p.week_start AND _end = p.week_end THEN
    RETURN p;
  END IF;

  IF _adjust_neighbors THEN
    FOR o IN SELECT * FROM public.weekly_plannings
              WHERE id <> p.id AND week_start <= _end AND week_end >= _start ORDER BY week_start FOR UPDATE
    LOOP
      o_start := o.week_start;
      o_end := o.week_end;
      IF o.week_start < _start THEN
        o_end := _start - 1;
      ELSIF o.week_end > _end THEN
        o_start := _end + 1;
      ELSE
        RAISE EXCEPTION 'O planning de % ficaria sem nenhum dia. Mude as datas dele antes.',
          public.planning_week_label(o.week_start, o.week_end) USING ERRCODE = '23514';
      END IF;
      UPDATE public.weekly_plannings SET week_start = o_start, week_end = o_end WHERE id = o.id;
      IF o.sprint_id IS NOT NULL AND o.status <> 'closed' THEN
        UPDATE public.sprints
           SET start_date = o_start, end_date = o_end,
               title = CASE WHEN title = 'Semana ' || public.planning_week_label(o.week_start, o.week_end)
                            THEN 'Semana ' || public.planning_week_label(o_start, o_end) ELSE title END
         WHERE id = o.sprint_id;
      END IF;
    END LOOP;
  END IF;

  old_label := public.planning_week_label(p.week_start, p.week_end);
  new_label := public.planning_week_label(_start, _end);

  SELECT id INTO old_next FROM public.weekly_plannings
   WHERE id <> p.id AND week_start > p.week_end ORDER BY week_start LIMIT 1;

  -- O trigger confere se cruza com outro planning e tira os feriados de fora do intervalo.
  UPDATE public.weekly_plannings SET week_start = _start, week_end = _end WHERE id = p.id;

  -- Sprint da semana acompanha (o título só muda se ainda for o automático).
  IF p.sprint_id IS NOT NULL THEN
    UPDATE public.sprints
       SET start_date = _start,
           end_date = _end,
           title = CASE WHEN title IN ('Semana ' || old_label, 'Semana ' || public.planning_week_label(p.week_start))
                        THEN 'Semana ' || new_label ELSE title END
     WHERE id = p.sprint_id;
  END IF;

  SELECT id INTO new_next FROM public.weekly_plannings
   WHERE id <> p.id AND week_start > _end ORDER BY week_start LIMIT 1;

  PERFORM public.refresh_planning_previous(p.id);
  IF old_next IS NOT NULL THEN
    PERFORM public.refresh_planning_previous(old_next);
  END IF;
  IF new_next IS NOT NULL AND new_next IS DISTINCT FROM old_next THEN
    PERFORM public.refresh_planning_previous(new_next);
  END IF;

  SELECT * INTO p FROM public.weekly_plannings WHERE id = _planning_id;
  RETURN p;
END;
$$;
REVOKE ALL ON FUNCTION public.set_planning_dates(uuid, date, date, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_planning_dates(uuid, date, date, boolean) TO authenticated;

-- 6. O gestor só lê -------------------------------------------------------------------
-- Travas (RESTRICTIVE) que só pegam quem está em manager_access como 'manager'.
CREATE OR REPLACE FUNCTION public.is_read_only_manager()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.manager_access WHERE user_id = auth.uid() AND kind = 'manager');
$$;
REVOKE ALL ON FUNCTION public.is_read_only_manager() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_read_only_manager() TO authenticated;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['projects', 'project_members', 'sprints', 'roadmap_items', 'task_comments', 'task_attachments']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Manager is read only: insert" ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS "Manager is read only: update" ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS "Manager is read only: delete" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Manager is read only: insert" ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated
                    WITH CHECK (NOT (SELECT public.is_read_only_manager()))', t);
    EXECUTE format('CREATE POLICY "Manager is read only: update" ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated
                    USING (NOT (SELECT public.is_read_only_manager()))', t);
    EXECUTE format('CREATE POLICY "Manager is read only: delete" ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated
                    USING (NOT (SELECT public.is_read_only_manager()))', t);
  END LOOP;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';
