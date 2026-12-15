-- "Tarefas avulsas": espaço fixo do time para atividades únicas, sem projeto.
-- E os dados que faltavam para os pontos do QA e os títulos da Corrida da Inovação.
--   1. projects.is_shared marca o espaço do time (só pode existir um) e ele é criado aqui.
--   2. Toda pessoa ativa participa; quem entrar depois é incluído sozinho.
--   3. Nele, cada um altera e exclui só o que é seu (responsável ou quem criou); Admin, tudo.
--   4. O espaço não pode ser excluído.
--   5. Puxar do Backlog sem projeto: o que não tem responsável fica com quem puxou.
--   6. hall_of_fame_data (só leitura): dificuldade, projeto e entrada em teste de cada teste,
--      projeto de cada tarefa e os bugs registrados.
-- "Demandas internas" continua como está. Nenhuma atividade existente é alterada.
-- Rollback: supabase/rollbacks/20270105000000_tarefas_avulsas_e_corrida_rollback.sql
BEGIN;

ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS is_shared boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS projects_one_shared_idx ON public.projects (is_shared) WHERE is_shared;

CREATE OR REPLACE FUNCTION public.is_shared_project(_project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.projects WHERE id = _project_id AND is_shared);
$$;
REVOKE ALL ON FUNCTION public.is_shared_project(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_shared_project(uuid) TO authenticated;

-- O dono é o mesmo de "Demandas internas"; sem ela, o primeiro Admin.
INSERT INTO public.projects (name, description, project_type, status, is_shared, user_id)
SELECT 'Tarefas avulsas', 'Atividades únicas, sem projeto, de todo o time.', 'log', 'active', true, o.id
FROM (
  SELECT coalesce(
    (SELECT user_id FROM public.projects WHERE id = '2cdead7b-8ca4-4c11-973e-a7a51905abe7'),
    (SELECT r.user_id FROM public.user_roles r JOIN public.profiles p ON p.id = r.user_id
      WHERE r.role = 'admin' AND p.is_active ORDER BY p.created_at LIMIT 1)
  ) AS id
) o
WHERE o.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.projects WHERE is_shared);

INSERT INTO public.project_members (project_id, user_id)
SELECT s.id, p.id
FROM public.projects s CROSS JOIN public.profiles p
WHERE s.is_shared AND p.is_active AND coalesce(p.email, '') NOT ILIKE 'old\_%'
ON CONFLICT DO NOTHING;

-- Conta nova (ou reativada) entra no espaço do time.
CREATE OR REPLACE FUNCTION public.join_shared_project()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_active AND coalesce(NEW.email, '') NOT ILIKE 'old\_%' THEN
    INSERT INTO public.project_members (project_id, user_id)
    SELECT id, NEW.id FROM public.projects WHERE is_shared
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.join_shared_project() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS profiles_join_shared_project ON public.profiles;
CREATE TRIGGER profiles_join_shared_project
  AFTER INSERT OR UPDATE OF is_active ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.join_shared_project();

CREATE OR REPLACE FUNCTION public.protect_shared_project()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'O espaço "%" é fixo do time e não pode ser excluído.', OLD.name USING ERRCODE = '23514';
END;
$$;
DROP TRIGGER IF EXISTS projects_protect_shared ON public.projects;
CREATE TRIGGER projects_protect_shared
  BEFORE DELETE ON public.projects
  FOR EACH ROW WHEN (OLD.is_shared) EXECUTE FUNCTION public.protect_shared_project();

-- Restritivas: somam-se às regras que já existem e só pesam no espaço do time.
DROP POLICY IF EXISTS "Shared project: update own items" ON public.roadmap_items;
CREATE POLICY "Shared project: update own items" ON public.roadmap_items
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (
    assignee_id IS NULL OR assignee_id = auth.uid() OR user_id = auth.uid()
    OR NOT public.is_shared_project(project_id)
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  )
  WITH CHECK (true);
DROP POLICY IF EXISTS "Shared project: delete own items" ON public.roadmap_items;
CREATE POLICY "Shared project: delete own items" ON public.roadmap_items
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (
    assignee_id IS NULL OR assignee_id = auth.uid() OR user_id = auth.uid()
    OR NOT public.is_shared_project(project_id)
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  );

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
    SELECT r.id, r.title, r.status, r.priority, r.difficulty_level, r.task_type, r.kind, r.project_id,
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
           a.roadmap_item_id, r.title, a.user_id, a.created_at, r.difficulty_level, r.project_id,
           -- Última entrada em Testando antes deste resultado.
           (SELECT max(e.created_at) FROM public.roadmap_item_activity e
             WHERE e.roadmap_item_id = a.roadmap_item_id AND e.action = 'status_change'
               AND e.to_value = 'testing' AND e.created_at <= a.created_at) AS entered_at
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
  -- Bugs registrados no período: quem encontrou.
  b AS (
    SELECT id, user_id, created_at FROM public.roadmap_items
    WHERE kind = 'bug' AND created_at >= _since
  ),
  ids AS (
    SELECT assignee_id AS id FROM t WHERE assignee_id IS NOT NULL
    UNION SELECT user_id FROM t
    UNION SELECT user_id FROM c WHERE user_id IS NOT NULL
    UNION SELECT user_id FROM q
    UNION SELECT user_id FROM b
  )
  SELECT jsonb_build_object(
    'tasks', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM t), '[]'::jsonb),
    'completions', COALESCE((SELECT jsonb_agg(to_jsonb(c)) FROM c), '[]'::jsonb),
    'tests', COALESCE((SELECT jsonb_agg(to_jsonb(q)) FROM q), '[]'::jsonb),
    'bugs', COALESCE((SELECT jsonb_agg(to_jsonb(b)) FROM b), '[]'::jsonb),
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

COMMIT;

NOTIFY pgrst, 'reload schema';
