-- Desfaz 20270105000000_tarefas_avulsas_e_corrida.sql.
-- O projeto "Tarefas avulsas" e as atividades dele NÃO são apagados: viram um projeto comum de
-- apontamento, com todos na equipe. Se quiser, exclua depois pela tela.
BEGIN;

DROP POLICY IF EXISTS "Shared project: update own items" ON public.roadmap_items;
DROP POLICY IF EXISTS "Shared project: delete own items" ON public.roadmap_items;
DROP TRIGGER IF EXISTS projects_protect_shared ON public.projects;
DROP FUNCTION IF EXISTS public.protect_shared_project();
DROP TRIGGER IF EXISTS profiles_join_shared_project ON public.profiles;
DROP FUNCTION IF EXISTS public.join_shared_project();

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

REVOKE ALL ON FUNCTION public.move_inbox_item_to_project(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.move_inbox_item_to_project(uuid, uuid) TO authenticated;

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
    SELECT r.id, r.title, r.status, r.priority, r.difficulty_level, r.task_type, r.kind,
           r.assignee_id, r.user_id, r.actual_hours, r.actual_minutes, r.depends_on_task_id,
           r.created_at, r.updated_at,
           coalesce(r.completed_at, r.updated_at) AS completed_at,
           -- Prazo da própria tarefa; sem ele, o último dia da sprint.
           coalesce((r.due_date AT TIME ZONE 'America/Sao_Paulo')::date, s.end_date) AS deadline,
           r.qa_reject_count, r.qa_approved_at, r.qa_approved_by
    FROM public.roadmap_items r
    LEFT JOIN public.sprints s ON s.id = r.sprint_id
    WHERE r.status = 'done' AND coalesce(r.completed_at, r.updated_at) >= _since
  ),
  c AS (
    SELECT a.roadmap_item_id,
           CASE WHEN a.from_value = 'testing'
                     AND t.qa_approved_by IS NOT NULL
                     AND a.user_id = t.qa_approved_by
                THEN coalesce(t.assignee_id, t.user_id)
                ELSE a.user_id END AS user_id,
           a.created_at
    FROM public.roadmap_item_activity a
    JOIN t ON t.id = a.roadmap_item_id
    WHERE a.action = 'status_change' AND a.to_value = 'done'
  ),
  -- Um teste por pessoa e atividade. Testar a própria atividade não conta.
  q AS (
    SELECT DISTINCT ON (a.roadmap_item_id, a.user_id)
           a.roadmap_item_id, r.title, a.user_id, a.created_at
    FROM public.roadmap_item_activity a
    JOIN public.roadmap_items r ON r.id = a.roadmap_item_id
    JOIN public.profiles p ON p.id = a.user_id
    WHERE a.action = 'status_change'
      AND a.from_value = 'testing'
      AND a.to_value IN ('done', 'in_progress')
      AND a.created_at >= _since
      AND (p.is_qa OR a.user_id = r.qa_approved_by OR a.user_id = r.qa_last_rejected_by)
      AND a.user_id <> coalesce(r.assignee_id, r.user_id)
    ORDER BY a.roadmap_item_id, a.user_id, a.created_at
  ),
  ids AS (
    SELECT assignee_id AS id FROM t WHERE assignee_id IS NOT NULL
    UNION SELECT user_id FROM t
    UNION SELECT user_id FROM c WHERE user_id IS NOT NULL
    UNION SELECT user_id FROM q
  )
  SELECT jsonb_build_object(
    'tasks', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM t), '[]'::jsonb),
    'completions', COALESCE((SELECT jsonb_agg(to_jsonb(c)) FROM c), '[]'::jsonb),
    'tests', COALESCE((SELECT jsonb_agg(to_jsonb(q)) FROM q), '[]'::jsonb),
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

DROP FUNCTION IF EXISTS public.is_shared_project(uuid);
DROP INDEX IF EXISTS public.projects_one_shared_idx;
ALTER TABLE public.projects DROP COLUMN IF EXISTS is_shared;

COMMIT;

NOTIFY pgrst, 'reload schema';
