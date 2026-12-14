-- Desfaz 20261227000000_qa_teste: volta as funções e regras como estavam antes do Teste (QA)
-- e apaga as colunas qa_* das atividades, profiles.is_qa e os avisos de QA.
-- As atividades continuam no status em que estão (inclusive "Testando").
BEGIN;

DROP POLICY IF EXISTS "QA can view tested roadmap items" ON public.roadmap_items;

DROP TRIGGER IF EXISTS roadmap_item_qa_notify_trg ON public.roadmap_items;
DROP TRIGGER IF EXISTS roadmap_item_testing_qa_trg ON public.roadmap_items;
DROP FUNCTION IF EXISTS public.notify_qa_transition();
DROP FUNCTION IF EXISTS public.roadmap_item_qa_guard();
DROP FUNCTION IF EXISTS public.list_qa_tasks();
DROP FUNCTION IF EXISTS public.qa_start_test(uuid);
DROP FUNCTION IF EXISTS public.qa_approve(uuid);
DROP FUNCTION IF EXISTS public.qa_reject(uuid, text);
DROP FUNCTION IF EXISTS public.qa_lock_testing_item(uuid);
DROP FUNCTION IF EXISTS public.set_user_qa(uuid, boolean);

-- Avisos de QA não cabem na regra antiga.
DELETE FROM public.notifications WHERE type IN ('qa_testing', 'qa_approved', 'qa_rejected');
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('impediment_person', 'demand_assigned', 'linked_task', 'impediment_resolved',
                  'planning_week', 'planning_task', 'inbox_assigned'));

-- validate_roadmap_item de 20261201000000_minutos_apontados.sql
CREATE OR REPLACE FUNCTION public.validate_roadmap_item()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.difficulty_level IS NOT NULL
       AND NEW.difficulty_level NOT IN ('easy', 'medium', 'hard') THEN
        RAISE EXCEPTION 'difficulty_level deve ser easy, medium ou hard';
    END IF;

    IF NEW.task_type IS NOT NULL
       AND NEW.task_type NOT IN ('BE', 'FE', 'DB', 'N8N') THEN
        RAISE EXCEPTION 'task_type deve ser BE, FE, DB ou N8N';
    END IF;

    IF NEW.status = 'done' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'done') THEN
        -- Exige minutos gastos ao concluir (vale para todos, inclusive IA e n8n).
        -- O gatilho de sincronização já converteu horas em minutos antes daqui.
        IF NEW.actual_minutes IS NULL OR NEW.actual_minutes <= 0 THEN
            RAISE EXCEPTION 'Informe quantos minutos foram gastos para concluir a tarefa.'
                USING ERRCODE = '23514';
        END IF;

        -- Quem pode concluir. Sem usuário logado (endpoint de IA / service_role) a
        -- chamada já foi autenticada pelo segredo do endpoint.
        IF auth.uid() IS NOT NULL
           AND NOT public.can_complete_roadmap_item(auth.uid(), NEW.user_id, NEW.assignee_id, NEW.project_id, NEW.sprint_id) THEN
            RAISE EXCEPTION 'Só o criador, o responsável, o dono do projeto ou da sprint, ou um admin pode concluir esta tarefa.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

-- guard_closed_week de 20261212000000_minha_semana_trava.sql
CREATE OR REPLACE FUNCTION public.guard_closed_week()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  week text;
BEGIN
  week := public.closed_week_of_sprint(OLD.sprint_id);
  IF week IS NULL THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF TG_OP = 'UPDATE'
     AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.actual_minutes IS NOT DISTINCT FROM OLD.actual_minutes
     AND NEW.actual_hours IS NOT DISTINCT FROM OLD.actual_hours
     AND NEW.estimated_minutes IS NOT DISTINCT FROM OLD.estimated_minutes
     AND NEW.estimated_hours IS NOT DISTINCT FROM OLD.estimated_hours
     AND NEW.sprint_id IS NOT DISTINCT FROM OLD.sprint_id THEN
    RETURN NEW;
  END IF;

  -- Sistema (endpoint de IA, rotinas do banco): passa.
  IF auth.uid() IS NULL THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Esta tarefa é da semana fechada (%). Só o Admin pode mudar, com justificativa.', week
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' AND public.current_move_reason() IS NULL THEN
    RAISE EXCEPTION 'Semana fechada (%): use "Ajustar semana fechada" e explique o motivo.', week
      USING ERRCODE = '23514';
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

-- O nome começa com "roadmap_item_closed" para rodar antes dos outros gatilhos BEFORE

-- hall_of_fame_data de 20261106000000_hall_of_fame_global.sql
CREATE OR REPLACE FUNCTION public.hall_of_fame_data(_since timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Não autorizado.' USING ERRCODE = '42501';
  END IF;

  WITH t AS (
    SELECT id, title, status, priority, difficulty_level, task_type, assignee_id, user_id,
           actual_hours, depends_on_task_id, created_at, updated_at
    FROM public.roadmap_items
    WHERE status = 'done' AND updated_at >= _since
  ),
  c AS (
    SELECT a.roadmap_item_id, a.user_id, a.created_at
    FROM public.roadmap_item_activity a
    JOIN t ON t.id = a.roadmap_item_id
    WHERE a.action = 'status_change' AND a.to_value = 'done'
  ),
  ids AS (
    SELECT assignee_id AS id FROM t WHERE assignee_id IS NOT NULL
    UNION SELECT user_id FROM t
    UNION SELECT user_id FROM c WHERE user_id IS NOT NULL
  )
  SELECT jsonb_build_object(
    'tasks', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM t), '[]'::jsonb),
    'completions', COALESCE((SELECT jsonb_agg(to_jsonb(c)) FROM c), '[]'::jsonb),
    'people', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'email', p.email, 'display_name', p.display_name, 'avatar_url', p.avatar_url
      ))
      FROM public.profiles p
      WHERE p.id IN (SELECT id FROM ids)
    ), '[]'::jsonb)
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.hall_of_fame_data(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hall_of_fame_data(timestamptz) TO authenticated;

-- project_card_stats de 20261225000000_projetos_fixados.sql (sem sprint_testing)
DROP FUNCTION IF EXISTS public.project_card_stats();
CREATE FUNCTION public.project_card_stats()
RETURNS TABLE (
  project_id uuid,
  open_count integer,
  overdue_count integer,
  blocked_count integer,
  last_activity timestamptz,
  sprint_id uuid,
  sprint_title text,
  sprint_done integer,
  sprint_total integer
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH today AS (
    SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS d
  ),
  tasks AS (
    SELECT r.project_id, r.status, r.due_date, r.updated_at, r.sprint_id
      FROM public.roadmap_items r
     WHERE r.project_id IS NOT NULL
  ),
  running AS (
    SELECT DISTINCT ON (t.project_id) t.project_id, s.id, s.title
      FROM tasks t
      JOIN public.sprints s ON s.id = t.sprint_id
      CROSS JOIN today
     WHERE s.status <> 'completed'
       AND s.finished_at IS NULL
       AND s.start_date <= today.d
       AND s.end_date >= today.d
     ORDER BY t.project_id, s.start_date DESC, s.id
  )
  SELECT t.project_id,
         count(*) FILTER (WHERE t.status <> 'done')::int,
         count(*) FILTER (WHERE t.status <> 'done' AND t.due_date IS NOT NULL
                            AND t.due_date::date < (SELECT d FROM today))::int,
         count(*) FILTER (WHERE t.status = 'blocked')::int,
         max(t.updated_at),
         rs.id,
         rs.title,
         count(*) FILTER (WHERE rs.id IS NOT NULL AND t.sprint_id = rs.id AND t.status = 'done')::int,
         count(*) FILTER (WHERE rs.id IS NOT NULL AND t.sprint_id = rs.id)::int
    FROM tasks t
    LEFT JOIN running rs ON rs.project_id = t.project_id
   GROUP BY t.project_id, rs.id, rs.title;
$$;

REVOKE ALL ON FUNCTION public.project_card_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.project_card_stats() TO authenticated;

ALTER TABLE public.roadmap_items
  DROP COLUMN IF EXISTS qa_state,
  DROP COLUMN IF EXISTS qa_entered_at,
  DROP COLUMN IF EXISTS qa_started_at,
  DROP COLUMN IF EXISTS qa_tester_id,
  DROP COLUMN IF EXISTS qa_reject_count,
  DROP COLUMN IF EXISTS qa_last_reject_reason,
  DROP COLUMN IF EXISTS qa_last_rejected_at,
  DROP COLUMN IF EXISTS qa_last_rejected_by,
  DROP COLUMN IF EXISTS qa_approved_at,
  DROP COLUMN IF EXISTS qa_approved_by;

DROP FUNCTION IF EXISTS public.is_qa(uuid);
ALTER TABLE public.profiles DROP COLUMN IF EXISTS is_qa;

COMMIT;

NOTIFY pgrst, 'reload schema';
