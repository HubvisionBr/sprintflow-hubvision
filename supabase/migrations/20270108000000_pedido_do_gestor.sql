-- Pedidos do gestor: ele cria atividades (a IA separa, ele revisa e confirma).
--   1. manager_ask em roadmap_items, inbox_items e planning_drafts: 'now' = para a sprint atual;
--      'next' = esperando o próximo planning; NULL = não é pedido do gestor. Só o banco grava.
--   2. manager_request_context: projetos, equipes, carga e concluídas, para sugerir quem faz.
--   3. manager_create_tasks: a única porta de criação do gestor. Ele continua sem alterar nem
--      apagar o que existe (as travas de 20270106000000_gestor.sql não mudam).
--   4. As funções do planning, do Backlog sem projeto, do Gestor e do Teste levam a marca junto.
-- Pode rodar antes do site e mais de uma vez.
-- Rollback: supabase/rollbacks/20270108000000_pedido_do_gestor_rollback.sql
BEGIN;

-- 1. Marca ----------------------------------------------------------------------------
ALTER TABLE public.roadmap_items ADD COLUMN IF NOT EXISTS manager_ask text CHECK (manager_ask IN ('now', 'next'));
ALTER TABLE public.inbox_items ADD COLUMN IF NOT EXISTS manager_ask text CHECK (manager_ask IN ('now', 'next'));
ALTER TABLE public.planning_drafts ADD COLUMN IF NOT EXISTS manager_ask text CHECK (manager_ask IN ('now', 'next'));
CREATE INDEX IF NOT EXISTS roadmap_items_manager_next_idx ON public.roadmap_items (created_at) WHERE manager_ask = 'next';

-- Pelo site ninguém põe nem tira a marca. "aa" roda antes de zz_track_plan_origin_trg.
CREATE OR REPLACE FUNCTION public.guard_manager_ask()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user = 'authenticated' THEN
    NEW.manager_ask := CASE WHEN TG_OP = 'UPDATE' THEN OLD.manager_ask END;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS aa_guard_manager_ask_trg ON public.roadmap_items;
CREATE TRIGGER aa_guard_manager_ask_trg BEFORE INSERT OR UPDATE ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_manager_ask();
DROP TRIGGER IF EXISTS aa_guard_manager_ask_trg ON public.inbox_items;
CREATE TRIGGER aa_guard_manager_ask_trg BEFORE INSERT OR UPDATE ON public.inbox_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_manager_ask();

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('impediment_person', 'demand_assigned', 'linked_task', 'impediment_resolved', 'planning_week', 'planning_task', 'inbox_assigned', 'qa_testing', 'qa_approved', 'qa_rejected', 'task_top', 'manager_request'));

-- 2. O que a tela precisa para sugerir -------------------------------------------------
CREATE OR REPLACE FUNCTION public.assert_can_request()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR (public.my_manager_access() IS NULL AND NOT public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Só o gestor ou o Admin pode criar pedidos.' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.assert_can_request() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.manager_request_context()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.assert_can_request();
  RETURN jsonb_build_object(
    'sprint', (SELECT jsonb_build_object('id', w.id, 'number', w.sprint_number, 'week_start', w.week_start, 'week_end', w.week_end)
                 FROM public.weekly_plannings w JOIN public.sprints s ON s.id = w.sprint_id
                WHERE w.status = 'active' AND s.status <> 'completed' AND s.finished_at IS NULL
                ORDER BY w.week_start DESC LIMIT 1),
    -- O que já foi pedido e espera o próximo planning.
    'waiting', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'project', x.name) ORDER BY x.created_at DESC)
        FROM (SELECT r.id, r.title, p.name, r.created_at FROM public.roadmap_items r JOIN public.projects p ON p.id = r.project_id
               WHERE r.manager_ask = 'next' AND r.sprint_id IS NULL AND r.status = 'backlog' AND r.plan_origin IS NULL
              UNION ALL
              SELECT i.id, i.title, NULL, i.created_at FROM public.inbox_items i WHERE i.manager_ask = 'next' AND i.source = 'manual') x), '[]'::jsonb),
    'projects', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name,
               'team', (SELECT coalesce(jsonb_agg(m.user_id), '[]'::jsonb) FROM public.project_members m WHERE m.project_id = p.id))
             ORDER BY p.name)
        FROM public.projects p
       WHERE coalesce(p.status, 'active') = 'active' AND coalesce(p.project_type, '') <> 'log'), '[]'::jsonb),
    'people', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', p.id,
               'name', coalesce(nullif(btrim(p.display_name), ''), split_part(p.email, '@', 1)),
               'avatar_url', p.avatar_url,
               'open', (SELECT count(*) FROM public.roadmap_items r
                         WHERE r.assignee_id = p.id AND r.project_id IS NOT NULL AND r.status <> 'done'))
             ORDER BY coalesce(nullif(btrim(p.display_name), ''), p.email))
        FROM public.profiles p
       WHERE p.is_active AND coalesce(p.email, '') NOT ILIKE 'old\_%'
         AND NOT EXISTS (SELECT 1 FROM public.manager_access g WHERE g.user_id = p.id AND g.kind = 'manager')), '[]'::jsonb),
    'done', coalesce((
      SELECT jsonb_agg(jsonb_build_object('title', x.title, 'project', x.project_id, 'person', x.assignee_id))
        FROM (SELECT r.title, r.project_id, r.assignee_id FROM public.roadmap_items r
               WHERE r.status = 'done' AND r.assignee_id IS NOT NULL AND r.project_id IS NOT NULL
               ORDER BY coalesce(r.completed_at, r.updated_at) DESC LIMIT 1000) x), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.manager_request_context() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_request_context() TO authenticated;

-- 3. Criar ----------------------------------------------------------------------------
-- _items: [{id, title, description, project_id, assignee_id, priority}]. O id vem da tela:
-- repetir o mesmo envio não cria de novo.
CREATE OR REPLACE FUNCTION public.manager_create_tasks(_items jsonb, _when text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  it record;
  sprint uuid;
  who uuid;
  n_tasks integer := 0;
  n_inbox integer := 0;
BEGIN
  PERFORM public.assert_can_request();
  IF _when IS NULL OR _when NOT IN ('now', 'next') THEN
    RAISE EXCEPTION 'Escolha quando as atividades entram.' USING ERRCODE = '23514';
  END IF;
  IF jsonb_typeof(_items) IS DISTINCT FROM 'array' OR jsonb_array_length(_items) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Envie de 1 a 100 atividades por vez.' USING ERRCODE = '23514';
  END IF;
  IF _when = 'now' THEN
    SELECT w.sprint_id INTO sprint FROM public.weekly_plannings w JOIN public.sprints s ON s.id = w.sprint_id
     WHERE w.status = 'active' AND s.status <> 'completed' AND s.finished_at IS NULL
     ORDER BY w.week_start DESC LIMIT 1;
    IF sprint IS NULL THEN
      RAISE EXCEPTION 'Nenhuma sprint em andamento. Escolha "No próximo planning".' USING ERRCODE = '23514';
    END IF;
  END IF;

  PERFORM set_config('sprintflow.reason', 'Pedido do gestor.', true);
  FOR it IN
    SELECT * FROM jsonb_to_recordset(_items)
      AS x(id uuid, title text, description text, project_id uuid, assignee_id uuid, priority text)
  LOOP
    IF it.id IS NULL THEN
      RAISE EXCEPTION 'Atividade sem identificação. Atualize a página e tente de novo.' USING ERRCODE = '23514';
    END IF;
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.roadmap_items WHERE id = it.id)
               OR EXISTS (SELECT 1 FROM public.inbox_items WHERE id = it.id);
    IF char_length(btrim(coalesce(it.title, ''))) NOT BETWEEN 2 AND 200 THEN
      RAISE EXCEPTION 'O título precisa ter de 2 a 200 letras: "%".', left(coalesce(it.title, ''), 40) USING ERRCODE = '23514';
    END IF;
    IF it.priority IS NULL OR it.priority NOT IN ('low', 'medium', 'high', 'critical') THEN
      RAISE EXCEPTION 'Escolha a importância de "%".', it.title USING ERRCODE = '23514';
    END IF;
    who := NULL;
    IF it.assignee_id IS NOT NULL THEN
      SELECT id INTO who FROM public.profiles WHERE id = it.assignee_id AND is_active;
      IF who IS NULL THEN
        RAISE EXCEPTION 'A pessoa escolhida para "%" não está mais ativa.', it.title USING ERRCODE = '23514';
      END IF;
    END IF;

    IF it.project_id IS NULL THEN
      INSERT INTO public.inbox_items (id, title, description, assignee_id, priority, source, created_by, manager_ask)
      VALUES (it.id, btrim(it.title), nullif(btrim(left(it.description, 5000)), ''), who, it.priority, 'manual', auth.uid(), _when);
      n_inbox := n_inbox + 1;
    ELSE
      IF NOT EXISTS (SELECT 1 FROM public.projects p WHERE p.id = it.project_id
                        AND coalesce(p.status, 'active') = 'active' AND coalesce(p.project_type, '') <> 'log') THEN
        RAISE EXCEPTION 'O projeto escolhido para "%" não está mais ativo.', it.title USING ERRCODE = '23514';
      END IF;
      IF who IS NOT NULL AND NOT public.is_project_member(it.project_id, who) THEN
        INSERT INTO public.project_members (project_id, user_id) VALUES (it.project_id, who) ON CONFLICT DO NOTHING;
      END IF;
      IF sprint IS NOT NULL THEN
        INSERT INTO public.sprint_projects (sprint_id, project_id) VALUES (sprint, it.project_id) ON CONFLICT DO NOTHING;
      END IF;
      PERFORM set_config('sprintflow.top', CASE WHEN _when = 'now' AND it.priority = 'critical' THEN 'on' ELSE '' END, true);
      INSERT INTO public.roadmap_items (id, title, description, project_id, assignee_id, priority, status, sprint_id, user_id, manager_ask)
      VALUES (it.id, btrim(it.title), nullif(btrim(left(it.description, 5000)), ''), it.project_id, who, it.priority,
              'backlog', sprint, auth.uid(), _when);
      PERFORM set_config('sprintflow.top', '', true);
      n_tasks := n_tasks + 1;
      -- O do próximo planning avisa quando o planning for finalizado.
      IF _when = 'now' AND who IS DISTINCT FROM auth.uid() THEN
        PERFORM public.notify_person(who, CASE WHEN it.priority = 'critical' THEN 'task_top' ELSE 'manager_request' END,
          CASE WHEN it.priority = 'critical' THEN 'Urgente, pedido do gestor: ' ELSE 'Pedido do gestor para você: ' END || btrim(it.title),
          (SELECT name FROM public.projects WHERE id = it.project_id), it.id, NULL);
      END IF;
    END IF;
  END LOOP;
  PERFORM set_config('sprintflow.reason', '', true);
  RETURN jsonb_build_object('tasks', n_tasks, 'inbox', n_inbox);
END;
$$;
REVOKE ALL ON FUNCTION public.manager_create_tasks(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_create_tasks(jsonb, text) TO authenticated;

-- 4. As funções que já existem levam a marca -------------------------------------------
-- Troca um trecho da função que está no banco; se ela mudou, para tudo sem alterar nada.
CREATE FUNCTION pg_temp.sf_swap(_fn text, _from text, _to text) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE
  def text := replace(pg_get_functiondef(('public.' || _fn)::regprocedure), E'\r', '');
BEGIN
  IF position(_to IN def) > 0 AND (length(_to) > length(_from) OR position(_from IN def) = 0) THEN
    RETURN;
  END IF;
  IF (length(def) - length(replace(def, _from, ''))) / length(_from) <> 1 THEN
    RAISE EXCEPTION '% mudou: não achei o trecho "%".', _fn, _from;
  END IF;
  EXECUTE replace(def, _from, _to);
END;
$f$;

SELECT pg_temp.sf_swap('track_plan_origin()', $t$NEW.plan_origin := CASE WHEN EXISTS ($t$, $t$NEW.plan_origin := CASE WHEN NEW.manager_ask IS DISTINCT FROM 'next' AND EXISTS ($t$);
SELECT pg_temp.sf_swap('track_plan_origin()', $t$      -- Escolhida em um planning: passa a ser planejada.$t$, $t$      -- Pedido guardado para o próximo planning que entrou antes dele.
      IF NEW.added_after_sprint_start AND NEW.manager_ask = 'next' AND NEW.plan_origin IS NULL THEN
        NEW.plan_origin := 'unplanned';
      END IF;
      -- Escolhida no planning: passa a ser planejada.$t$);
SELECT pg_temp.sf_swap('manager_inbox(uuid)', $t$     -- O que está sendo montado no próximo planning ainda não é desta sprint.$t$, $t$     -- O que espera ou está sendo montado no próximo planning não é desta sprint.
     AND (i.manager_ask IS DISTINCT FROM 'next' OR i.source = 'planning' OR i.created_at <= w.finalized_at)$t$);
SELECT pg_temp.sf_swap('manager_sprint(uuid)', $t$'created_at', r.created_at, 'is_top', r.is_top,$t$, $t$'created_at', r.created_at, 'manager_ask', r.manager_ask, 'is_top', r.is_top,$t$);
SELECT pg_temp.sf_swap('manager_sprint(uuid)', $t$'created_at', i.created_at, 'is_top', false,$t$, $t$'created_at', i.created_at, 'manager_ask', i.manager_ask, 'is_top', false,$t$);
SELECT pg_temp.sf_swap('list_qa_tasks()', $t$ t.is_top, t.plan_origin,$t$, $t$ t.is_top, t.manager_ask, t.plan_origin,$t$);
SELECT pg_temp.sf_swap('move_inbox_item_to_project(uuid,uuid)', $t$     planning_id, created_at)$t$, $t$     planning_id, manager_ask, created_at)$t$);
SELECT pg_temp.sf_swap('move_inbox_item_to_project(uuid,uuid)', $t$it.planning_id, it.created_at)$t$, $t$it.planning_id, it.manager_ask, it.created_at)$t$);
SELECT pg_temp.sf_swap('move_inbox_item_to_project(uuid,uuid)', $t$  INSERT INTO public.roadmap_items$t$, $t$  -- Pedido urgente do gestor: ao ganhar projeto, vai para o topo.
  PERFORM set_config('sprintflow.top', CASE WHEN it.manager_ask = 'now' AND it.priority = 'critical' THEN 'on' ELSE '' END, true);
  INSERT INTO public.roadmap_items$t$);
SELECT pg_temp.sf_swap('move_inbox_item_to_project(uuid,uuid)', $t$  PERFORM set_config('sprintflow.reason', '', true);$t$, $t$  PERFORM set_config('sprintflow.reason', '', true);
  PERFORM set_config('sprintflow.top', '', true);$t$);
SELECT pg_temp.sf_swap('pull_inbox_to_planning(uuid[])', $t$(planning_id, kind, title, description, assignee_id, estimated_minutes, priority, task_type)$t$, $t$(planning_id, kind, title, description, assignee_id, estimated_minutes, priority, task_type, manager_ask)$t$);
SELECT pg_temp.sf_swap('pull_inbox_to_planning(uuid[])', $t$i.estimated_minutes, i.priority, i.task_type$t$, $t$i.estimated_minutes, i.priority, i.task_type, i.manager_ask$t$);
SELECT pg_temp.sf_swap('send_drafts_to_inbox(uuid[])', $t$priority, task_type, source, planning_id, planning_week, created_by)$t$, $t$priority, task_type, manager_ask, source, planning_id, planning_week, created_by)$t$);
SELECT pg_temp.sf_swap('send_drafts_to_inbox(uuid[])', $t$d.priority, d.task_type, 'planning',$t$, $t$d.priority, d.task_type, d.manager_ask, 'planning',$t$);
SELECT pg_temp.sf_swap('finalize_planning(uuid)', $t$priority, task_type, status, sprint_id, user_id)$t$, $t$priority, task_type, manager_ask, status, sprint_id, user_id)$t$);
SELECT pg_temp.sf_swap('finalize_planning(uuid)', $t$d.priority, d.task_type, 'backlog', new_sprint,$t$, $t$d.priority, d.task_type, d.manager_ask, 'backlog', new_sprint,$t$);
SELECT pg_temp.sf_swap('notify_inbox_assignee()', $t$  IF NEW.assignee_id IS NULL THEN$t$, $t$  IF NEW.assignee_id IS NULL OR (NEW.manager_ask = 'next' AND NEW.source <> 'planning') THEN$t$);
DROP FUNCTION pg_temp.sf_swap(text, text, text);

COMMIT;

NOTIFY pgrst, 'reload schema';
