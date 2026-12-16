-- Volta às funções de antes e tira a marca. As atividades criadas ficam; só o selo some.
BEGIN;
DROP FUNCTION IF EXISTS public.manager_create_tasks(jsonb, text);
DROP FUNCTION IF EXISTS public.manager_request_context();
DROP FUNCTION IF EXISTS public.assert_can_request();

CREATE FUNCTION pg_temp.sf_swap(_fn text, _from text, _to text) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE
  def text := replace(pg_get_functiondef(('public.' || _fn)::regprocedure), E'\r', '');
BEGIN
  IF position(_from IN def) = 0 AND position(_to IN def) > 0 THEN
    RETURN;
  END IF;
  IF (length(def) - length(replace(def, _from, ''))) / length(_from) <> 1 THEN
    RAISE EXCEPTION '% mudou: não achei o trecho "%".', _fn, _from;
  END IF;
  EXECUTE replace(def, _from, _to);
END;
$f$;

SELECT pg_temp.sf_swap('notify_inbox_assignee()', $t$  IF NEW.assignee_id IS NULL OR (NEW.manager_ask = 'next' AND NEW.source <> 'planning') THEN$t$, $t$  IF NEW.assignee_id IS NULL THEN$t$);
SELECT pg_temp.sf_swap('finalize_planning(uuid)', $t$d.priority, d.task_type, d.manager_ask, 'backlog', new_sprint,$t$, $t$d.priority, d.task_type, 'backlog', new_sprint,$t$);
SELECT pg_temp.sf_swap('finalize_planning(uuid)', $t$priority, task_type, manager_ask, status, sprint_id, user_id)$t$, $t$priority, task_type, status, sprint_id, user_id)$t$);
SELECT pg_temp.sf_swap('send_drafts_to_inbox(uuid[])', $t$d.priority, d.task_type, d.manager_ask, 'planning',$t$, $t$d.priority, d.task_type, 'planning',$t$);
SELECT pg_temp.sf_swap('send_drafts_to_inbox(uuid[])', $t$priority, task_type, manager_ask, source, planning_id, planning_week, created_by)$t$, $t$priority, task_type, source, planning_id, planning_week, created_by)$t$);
SELECT pg_temp.sf_swap('pull_inbox_to_planning(uuid[])', $t$i.estimated_minutes, i.priority, i.task_type, i.manager_ask$t$, $t$i.estimated_minutes, i.priority, i.task_type$t$);
SELECT pg_temp.sf_swap('pull_inbox_to_planning(uuid[])', $t$(planning_id, kind, title, description, assignee_id, estimated_minutes, priority, task_type, manager_ask)$t$, $t$(planning_id, kind, title, description, assignee_id, estimated_minutes, priority, task_type)$t$);
SELECT pg_temp.sf_swap('move_inbox_item_to_project(uuid,uuid)', $t$  PERFORM set_config('sprintflow.reason', '', true);
  PERFORM set_config('sprintflow.top', '', true);$t$, $t$  PERFORM set_config('sprintflow.reason', '', true);$t$);
SELECT pg_temp.sf_swap('move_inbox_item_to_project(uuid,uuid)', $t$  -- Pedido urgente do gestor: ao ganhar projeto, vai para o topo.
  PERFORM set_config('sprintflow.top', CASE WHEN it.manager_ask = 'now' AND it.priority = 'critical' THEN 'on' ELSE '' END, true);
  INSERT INTO public.roadmap_items$t$, $t$  INSERT INTO public.roadmap_items$t$);
SELECT pg_temp.sf_swap('move_inbox_item_to_project(uuid,uuid)', $t$it.planning_id, it.manager_ask, it.created_at)$t$, $t$it.planning_id, it.created_at)$t$);
SELECT pg_temp.sf_swap('move_inbox_item_to_project(uuid,uuid)', $t$     planning_id, manager_ask, created_at)$t$, $t$     planning_id, created_at)$t$);
SELECT pg_temp.sf_swap('list_qa_tasks()', $t$ t.is_top, t.manager_ask, t.plan_origin,$t$, $t$ t.is_top, t.plan_origin,$t$);
SELECT pg_temp.sf_swap('manager_sprint(uuid)', $t$'created_at', i.created_at, 'manager_ask', i.manager_ask, 'is_top', false,$t$, $t$'created_at', i.created_at, 'is_top', false,$t$);
SELECT pg_temp.sf_swap('manager_sprint(uuid)', $t$'created_at', r.created_at, 'manager_ask', r.manager_ask, 'is_top', r.is_top,$t$, $t$'created_at', r.created_at, 'is_top', r.is_top,$t$);
SELECT pg_temp.sf_swap('manager_inbox(uuid)', $t$     -- O que espera ou está sendo montado no próximo planning não é desta sprint.
     AND (i.manager_ask IS DISTINCT FROM 'next' OR i.source = 'planning' OR i.created_at <= w.finalized_at)$t$, $t$     -- O que está sendo montado no próximo planning ainda não é desta sprint.$t$);
SELECT pg_temp.sf_swap('track_plan_origin()', $t$      -- Pedido guardado para o próximo planning que entrou antes dele.
      IF NEW.added_after_sprint_start AND NEW.manager_ask = 'next' AND NEW.plan_origin IS NULL THEN
        NEW.plan_origin := 'unplanned';
      END IF;
      -- Escolhida no planning: passa a ser planejada.$t$, $t$      -- Escolhida em um planning: passa a ser planejada.$t$);
SELECT pg_temp.sf_swap('track_plan_origin()', $t$NEW.plan_origin := CASE WHEN NEW.manager_ask IS DISTINCT FROM 'next' AND EXISTS ($t$, $t$NEW.plan_origin := CASE WHEN EXISTS ($t$);
DROP FUNCTION pg_temp.sf_swap(text, text, text);

UPDATE public.notifications SET type = 'demand_assigned' WHERE type = 'manager_request';
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('impediment_person', 'demand_assigned', 'linked_task', 'impediment_resolved', 'planning_week', 'planning_task', 'inbox_assigned', 'qa_testing', 'qa_approved', 'qa_rejected', 'task_top'));
DROP TRIGGER IF EXISTS aa_guard_manager_ask_trg ON public.roadmap_items;
DROP TRIGGER IF EXISTS aa_guard_manager_ask_trg ON public.inbox_items;
DROP FUNCTION IF EXISTS public.guard_manager_ask();
ALTER TABLE public.roadmap_items DROP COLUMN IF EXISTS manager_ask;
ALTER TABLE public.inbox_items DROP COLUMN IF EXISTS manager_ask;
ALTER TABLE public.planning_drafts DROP COLUMN IF EXISTS manager_ask;
COMMIT;

NOTIFY pgrst, 'reload schema';
