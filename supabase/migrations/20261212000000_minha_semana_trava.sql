-- Minha semana e trava da semana fechada (Etapa 1D do Planning semanal).
--
--   1. my_week(): o planning em andamento (semana, objetivo, sprint) e as horas da pessoa
--      logada na semana. Qualquer pessoa logada chama; não abre as tabelas do planning.
--   2. closed_week_of_sprint(): se a sprint é de uma semana FECHADA, devolve "30/11 a 04/12".
--   3. Trava: numa semana fechada, status, tempo (gasto e estimado) e sprint das tarefas só
--      mudam pelo Admin, com justificativa (admin_adjust_closed_task). Excluir também só o
--      Admin. Rotinas do sistema (endpoint de IA, sem usuário logado) não são barradas.
--   4. Movimentações: mudança de status, tempo gasto e estimativa passa a guardar a
--      justificativa quando houver (antes só a troca de sprint guardava).
--
-- Depende de 20261211000000_planning_semanal.sql.
-- Rollback em supabase/rollbacks/20261212000000_minha_semana_trava_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Minha semana
-- ============================================================

CREATE OR REPLACE FUNCTION public.my_week()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.weekly_plannings%ROWTYPE;
  per_day integer;
  wdays smallint[];
  adj integer;
  days integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT * INTO p FROM public.weekly_plannings
   WHERE status = 'active' ORDER BY week_start DESC LIMIT 1;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT available_minutes INTO adj FROM public.planning_capacity
   WHERE planning_id = p.id AND user_id = auth.uid();
  IF adj IS NULL THEN
    SELECT pr.work_minutes_per_day, pr.work_days INTO per_day, wdays
      FROM public.profiles pr WHERE pr.id = auth.uid();
    SELECT count(*) INTO days
      FROM unnest(coalesce(wdays, '{1,2,3,4,5}'::smallint[])) d
     WHERE NOT (d = ANY (p.days_off));
    adj := coalesce(per_day, 480) * days;
  END IF;

  RETURN jsonb_build_object(
    'id', p.id,
    'week_start', p.week_start,
    'week_end', p.week_end,
    'days_off', to_jsonb(p.days_off),
    'notes', p.notes,
    'sprint_id', p.sprint_id,
    'finalized_at', p.finalized_at,
    'available_minutes', adj);
END;
$$;

REVOKE ALL ON FUNCTION public.my_week() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_week() TO authenticated;

-- ============================================================
-- 2. Semana fechada
-- ============================================================

CREATE OR REPLACE FUNCTION public.closed_week_of_sprint(_sprint_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.planning_week_label(week_start)
    FROM public.weekly_plannings
   WHERE _sprint_id IS NOT NULL AND sprint_id = _sprint_id AND status = 'closed'
   LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.closed_week_of_sprint(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.closed_week_of_sprint(uuid) TO authenticated, service_role;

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
-- (ordem alfabética): a tarefa travada nem chega às outras regras.
DROP TRIGGER IF EXISTS roadmap_item_closed_week_guard_trg ON public.roadmap_items;
CREATE TRIGGER roadmap_item_closed_week_guard_trg
  BEFORE UPDATE OR DELETE ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_closed_week();

-- Ajuste do Admin numa tarefa de semana fechada: status e/ou tempo gasto, com motivo.
CREATE OR REPLACE FUNCTION public.admin_adjust_closed_task(
  _task_id uuid,
  _status text,
  _actual_minutes integer,
  _justification text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t public.roadmap_items%ROWTYPE;
  week text;
BEGIN
  PERFORM public.assert_admin();
  IF char_length(btrim(coalesce(_justification, ''))) < 10 THEN
    RAISE EXCEPTION 'Explique o motivo do ajuste (pelo menos 10 letras).' USING ERRCODE = '23514';
  END IF;
  SELECT * INTO t FROM public.roadmap_items WHERE id = _task_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tarefa não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  week := public.closed_week_of_sprint(t.sprint_id);
  IF week IS NULL THEN
    RAISE EXCEPTION 'Esta tarefa não é de uma semana fechada.' USING ERRCODE = '23514';
  END IF;
  IF _status IS NOT NULL AND _status NOT IN ('backlog', 'in_progress', 'testing', 'done') THEN
    RAISE EXCEPTION 'Status inválido para o ajuste.' USING ERRCODE = '22023';
  END IF;
  IF _actual_minutes IS NOT NULL AND _actual_minutes < 0 THEN
    RAISE EXCEPTION 'O tempo não pode ser negativo.' USING ERRCODE = '23514';
  END IF;

  PERFORM set_config('sprintflow.reason',
    'Ajuste em semana fechada (' || week || '): ' || btrim(_justification), true);
  UPDATE public.roadmap_items
     SET status = coalesce(_status, status),
         actual_minutes = coalesce(_actual_minutes, actual_minutes)
   WHERE id = _task_id;
  PERFORM set_config('sprintflow.reason', '', true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_adjust_closed_task(uuid, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_adjust_closed_task(uuid, text, integer, text) TO authenticated;

-- ============================================================
-- 3. Movimentações: status, tempo e estimativa com justificativa
--    (cópia de 20261208000000_sprints_equipe.sql; só essas três chamadas mudaram)
-- ============================================================

CREATE OR REPLACE FUNCTION public.track_task_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  reason text := public.current_move_reason();
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.log_task_event(NEW, 'created', NULL, NEW.status, NULL, public.sprint_label(NEW.sprint_id), reason);
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    PERFORM public.log_task_event(OLD, 'deleted', OLD.status, NULL, public.sprint_label(OLD.sprint_id), NULL, reason);
    RETURN OLD;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM public.log_task_event(NEW, 'status', OLD.status, NEW.status, NULL, NULL, reason);
  END IF;
  IF NEW.sprint_id IS DISTINCT FROM OLD.sprint_id THEN
    PERFORM public.log_task_event(NEW, 'sprint', OLD.sprint_id::text, NEW.sprint_id::text,
      public.sprint_label(OLD.sprint_id), public.sprint_label(NEW.sprint_id),
      coalesce(reason, CASE WHEN OLD.sprint_id IS NOT NULL
                             AND NOT EXISTS (SELECT 1 FROM public.sprints WHERE id = OLD.sprint_id)
                            THEN 'A sprint foi excluída.' END));
  END IF;
  IF NEW.assignee_id IS DISTINCT FROM OLD.assignee_id THEN
    PERFORM public.log_task_event(NEW, 'assignee', OLD.assignee_id::text, NEW.assignee_id::text,
      CASE WHEN OLD.assignee_id IS NULL THEN 'Sem responsável' ELSE public.person_short_name(OLD.assignee_id) END,
      CASE WHEN NEW.assignee_id IS NULL THEN 'Sem responsável' ELSE public.person_short_name(NEW.assignee_id) END);
  END IF;
  IF NEW.priority IS DISTINCT FROM OLD.priority THEN
    PERFORM public.log_task_event(NEW, 'priority', OLD.priority, NEW.priority);
  END IF;
  IF NEW.due_date IS DISTINCT FROM OLD.due_date THEN
    PERFORM public.log_task_event(NEW, 'due_date', OLD.due_date::text, NEW.due_date::text,
      to_char(OLD.due_date AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY'),
      to_char(NEW.due_date AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY'));
  END IF;
  IF NEW.title IS DISTINCT FROM OLD.title THEN
    PERFORM public.log_task_event(NEW, 'title', OLD.title, NEW.title);
  END IF;
  IF NEW.description IS DISTINCT FROM OLD.description THEN
    PERFORM public.log_task_event(NEW, 'description', OLD.description, NEW.description);
  END IF;
  IF NEW.actual_minutes IS DISTINCT FROM OLD.actual_minutes THEN
    PERFORM public.log_task_event(NEW, 'minutes', OLD.actual_minutes::text, NEW.actual_minutes::text, NULL, NULL, reason);
  END IF;
  IF NEW.estimated_minutes IS DISTINCT FROM OLD.estimated_minutes THEN
    PERFORM public.log_task_event(NEW, 'estimate', OLD.estimated_minutes::text, NEW.estimated_minutes::text, NULL, NULL, reason);
  END IF;
  IF NEW.project_id IS DISTINCT FROM OLD.project_id THEN
    PERFORM public.log_task_event(NEW, 'project', OLD.project_id::text, NEW.project_id::text,
      (SELECT name FROM public.projects WHERE id = OLD.project_id),
      (SELECT name FROM public.projects WHERE id = NEW.project_id));
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;

NOTIFY pgrst, 'reload schema';
