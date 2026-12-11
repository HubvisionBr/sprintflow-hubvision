-- ============================================================
-- Avisos do planning e do Backlog sem projeto + "Previstas no planning" em Minhas tarefas
--
--   1. notifications.inbox_item_id (aviso de um item do Backlog sem projeto) e os tipos
--      novos 'planning_task' (tarefa da semana) e 'inbox_assigned' (item sem projeto com você).
--   2. notify_person: igual ao notify_user, mas avisa mesmo quem fez a ação (ex.: o Admin
--      que finaliza o planning e é responsável por tarefas também recebe o aviso).
--   3. finalize_planning: no lugar do aviso único "Sua semana: N tarefas", um aviso por
--      atividade, que abre a tarefa. O resto do Finalizar não muda.
--   4. Item do Backlog sem projeto com responsável (novo ou trocado) -> aviso para ele, que
--      abre o item no Backlog sem projeto. Quem anota para si mesmo não é avisado, exceto
--      quando o item vem do planning.
--   5. move_inbox_item_to_project: ao virar tarefa, os avisos do item passam a abrir a tarefa.
--   6. my_planned_drafts(): as atividades do planning em preparação que estão com você
--      (para "Minhas tarefas", sem abrir o planning inteiro).
--
-- Depende de 20261218 (finalize_planning) e 20261221 (Backlog sem projeto).
-- Rollback em supabase/rollbacks/20261224000000_avisos_minhas_tarefas_rollback.sql.
-- ============================================================

BEGIN;

-- 1. Avisos de itens do Backlog sem projeto ----------------------------------
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS inbox_item_id uuid REFERENCES public.inbox_items(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS notifications_inbox_item_idx
  ON public.notifications (inbox_item_id) WHERE inbox_item_id IS NOT NULL;

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('impediment_person', 'demand_assigned', 'linked_task', 'impediment_resolved',
                  'planning_week', 'planning_task', 'inbox_assigned'));

-- 2. Aviso que vale também para quem fez a ação ------------------------------
CREATE OR REPLACE FUNCTION public.notify_person(
  _user_id uuid,
  _type text,
  _title text,
  _body text,
  _item_id uuid,
  _inbox_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF _user_id IS NULL THEN
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id AND coalesce(is_active, true)) THEN
    RETURN;
  END IF;
  INSERT INTO public.notifications (user_id, actor_id, type, title, body, roadmap_item_id, inbox_item_id)
  VALUES (_user_id, auth.uid(), _type, left(_title, 200), left(_body, 1000), _item_id, _inbox_id);
END;
$$;

REVOKE ALL ON FUNCTION public.notify_person(uuid, text, text, text, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- 3. Finalizar planning com um aviso por atividade ---------------------------
CREATE OR REPLACE FUNCTION public.finalize_planning(_planning_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.weekly_plannings%ROWTYPE;
  prev public.weekly_plannings%ROWTYPE;
  prev_sprint public.sprints%ROWTYPE;
  dr record;
  label text;
  bad integer;
  project_ids uuid[];
  new_sprint uuid;
  n_created integer := 0;
  n_pulled integer := 0;
  n_carried integer := 0;
  n_backlog integer := 0;
  n_notified integer := 0;
  n_joined integer := 0;
  moved integer;
  person record;
BEGIN
  PERFORM public.assert_admin();
  SELECT * INTO p FROM public.weekly_plannings WHERE id = _planning_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Planning não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF p.status <> 'preparing' THEN
    RAISE EXCEPTION 'Este planning já foi finalizado.' USING ERRCODE = '23514';
  END IF;
  label := public.planning_week_label(p.week_start);

  -- Pendências atualizadas antes de conferir.
  PERFORM public.sync_planning_carryover(_planning_id);

  -- Conferências (sobre o que entra na semana)
  SELECT count(*) INTO bad FROM public.planning_drafts
   WHERE planning_id = _planning_id AND decision = 'include'
     AND source = 'ai' AND review_status = 'pending';
  IF bad > 0 THEN
    RAISE EXCEPTION '% sugestão(ões) da IA ainda a revisar. Confirme, edite ou exclua antes de finalizar.', bad
      USING ERRCODE = '23514';
  END IF;

  SELECT count(*) INTO bad FROM public.planning_drafts
   WHERE planning_id = _planning_id AND decision = 'include'
     AND (project_id IS NULL OR assignee_id IS NULL OR char_length(btrim(title)) < 2);
  IF bad > 0 THEN
    RAISE EXCEPTION '% atividade(s) sem título, projeto ou responsável. Complete antes de finalizar.', bad
      USING ERRCODE = '23514';
  END IF;

  -- Responsável pode ser qualquer pessoa ATIVA da plataforma (quem não é do projeto entra
  -- nele logo abaixo, antes de criar as tarefas).
  SELECT count(*) INTO bad FROM public.planning_drafts d
    LEFT JOIN public.profiles pr ON pr.id = d.assignee_id
   WHERE d.planning_id = _planning_id AND d.decision = 'include'
     AND NOT coalesce(pr.is_active, false);
  IF bad > 0 THEN
    RAISE EXCEPTION '% atividade(s) com responsável de conta desativada. Troque o responsável.', bad USING ERRCODE = '23514';
  END IF;

  SELECT count(*) INTO bad FROM public.planning_drafts d
    JOIN public.roadmap_items r ON r.id = d.task_id
   WHERE d.planning_id = _planning_id AND d.kind = 'existing'
     AND (r.sprint_id IS NOT NULL OR r.status = 'done');
  IF bad > 0 THEN
    RAISE EXCEPTION '% tarefa(s) puxada(s) do backlog já foram concluídas ou entraram em outra sprint. Tire da lista.', bad
      USING ERRCODE = '23514';
  END IF;

  SELECT coalesce(array_agg(DISTINCT project_id), '{}') INTO project_ids
    FROM public.planning_drafts WHERE planning_id = _planning_id AND decision = 'include';
  IF cardinality(project_ids) = 0 THEN
    RAISE EXCEPTION 'Nenhuma atividade para a semana. Crie ou puxe ao menos uma.' USING ERRCODE = '23514';
  END IF;

  -- 0. Quem vai trabalhar num projeto de que não participa entra na equipe dele.
  INSERT INTO public.project_members (project_id, user_id)
  SELECT DISTINCT d.project_id, d.assignee_id
    FROM public.planning_drafts d
   WHERE d.planning_id = _planning_id AND d.decision = 'include'
     AND NOT public.is_project_member(d.project_id, d.assignee_id)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n_joined = ROW_COUNT;

  -- 1. Sprint da semana (sprint da equipe com todos os projetos envolvidos)
  new_sprint := public.create_team_sprint('Semana ' || label, p.notes, p.week_start, p.week_end, project_ids);
  -- Liga já a sprint ao planning (ainda sem finalized_at): assim o que entra agora conta
  -- como planejado, mesmo que o planning seja finalizado no meio da semana.
  UPDATE public.weekly_plannings SET sprint_id = new_sprint WHERE id = _planning_id;

  -- 2. Fecha a semana anterior e move as pendências
  IF p.previous_planning_id IS NOT NULL THEN
    SELECT * INTO prev FROM public.weekly_plannings WHERE id = p.previous_planning_id FOR UPDATE;
    IF prev.sprint_id IS NOT NULL THEN
      SELECT * INTO prev_sprint FROM public.sprints WHERE id = prev.sprint_id;
      IF FOUND AND prev_sprint.status <> 'completed' AND prev_sprint.finished_at IS NULL THEN
        PERFORM public.complete_sprint(prev.sprint_id, 'keep', NULL);
      END IF;

      -- Puxadas para esta semana (com as mudanças feitas no planning)
      PERFORM set_config('sprintflow.reason',
        'Planning da semana ' || label || ': pendência da semana anterior puxada para esta semana.', true);
      FOR dr IN
        SELECT * FROM public.planning_drafts
         WHERE planning_id = _planning_id AND kind = 'carryover' AND decision = 'include'
      LOOP
        UPDATE public.roadmap_items
           SET sprint_id = new_sprint,
               carry_over_count = carry_over_count + 1,
               assignee_id = dr.assignee_id,
               estimated_minutes = coalesce(dr.estimated_minutes, estimated_minutes),
               priority = dr.priority
         WHERE id = dr.task_id AND sprint_id = prev.sprint_id AND status <> 'done';
        GET DIAGNOSTICS moved = ROW_COUNT;
        n_carried := n_carried + moved;
      END LOOP;

      -- O resto das abertas volta para o backlog do projeto
      PERFORM set_config('sprintflow.reason',
        'Planning da semana ' || label || ': pendência da semana anterior não puxada, voltou para o backlog.', true);
      UPDATE public.roadmap_items
         SET sprint_id = NULL,
             carry_over_count = carry_over_count + 1
       WHERE sprint_id = prev.sprint_id AND status <> 'done';
      GET DIAGNOSTICS n_backlog = ROW_COUNT;

      UPDATE public.sprints
         SET close_snapshot = coalesce(close_snapshot, '{}'::jsonb) || jsonb_build_object(
               'destination', 'planning', 'target_sprint_id', new_sprint,
               'moved', n_carried + n_backlog, 'to_backlog', n_backlog)
       WHERE id = prev.sprint_id;
    END IF;

    UPDATE public.weekly_plannings SET status = 'closed', closed_at = now() WHERE id = prev.id;
  END IF;

  -- 3. Puxadas do backlog
  PERFORM set_config('sprintflow.reason', 'Planning da semana ' || label || ': puxada do backlog.', true);
  FOR dr IN
    SELECT * FROM public.planning_drafts WHERE planning_id = _planning_id AND kind = 'existing'
  LOOP
    UPDATE public.roadmap_items
       SET sprint_id = new_sprint,
           assignee_id = dr.assignee_id,
           estimated_minutes = coalesce(dr.estimated_minutes, estimated_minutes),
           priority = dr.priority
     WHERE id = dr.task_id;
    n_pulled := n_pulled + 1;
  END LOOP;

  -- 4. Tarefas novas
  PERFORM set_config('sprintflow.reason', 'Planning da semana ' || label || '.', true);
  INSERT INTO public.roadmap_items
    (title, description, project_id, assignee_id, estimated_minutes, priority, task_type, status, sprint_id, user_id)
  SELECT btrim(d.title), nullif(btrim(coalesce(d.description, '')), ''), d.project_id, d.assignee_id,
         d.estimated_minutes, d.priority, d.task_type, 'backlog', new_sprint, auth.uid()
    FROM public.planning_drafts d
   WHERE d.planning_id = _planning_id AND d.kind = 'new';
  GET DIAGNOSTICS n_created = ROW_COUNT;
  PERFORM set_config('sprintflow.reason', '', true);

  -- 5. Planning em andamento (daqui para frente, o que entrar é "Não planejada")
  UPDATE public.weekly_plannings
     SET status = 'active', finalized_at = now(), finalized_by = auth.uid()
   WHERE id = _planning_id;

  -- 6. Um aviso por atividade para o responsável (também para quem finalizou, se for o
  --    responsável). Clicar no aviso abre a tarefa.
  FOR person IN
    SELECT r.id, r.assignee_id, r.title, r.estimated_minutes, pj.name AS project_name,
           CASE WHEN pj.task_prefix IS NOT NULL AND r.task_number IS NOT NULL
                THEN pj.task_prefix || '-' || r.task_number END AS task_key
      FROM public.roadmap_items r
      JOIN public.projects pj ON pj.id = r.project_id
     WHERE r.sprint_id = new_sprint AND r.assignee_id IS NOT NULL
     ORDER BY r.assignee_id, pj.name, r.task_number
  LOOP
    PERFORM public.notify_person(
      person.assignee_id,
      'planning_task',
      'Nova tarefa para você: ' || coalesce(person.task_key || ' ', '') || person.title,
      'Planning da semana ' || label || ' · ' || person.project_name
        || CASE WHEN coalesce(person.estimated_minutes, 0) > 0
                THEN ' · ~' || public.format_minutes_pt(person.estimated_minutes) ELSE '' END,
      person.id,
      NULL);
    n_notified := n_notified + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'sprint_id', new_sprint,
    'created', n_created,
    'pulled', n_pulled,
    'carried', n_carried,
    'to_backlog', n_backlog,
    'people', n_notified,
    'joined', n_joined);
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_planning(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalize_planning(uuid) TO authenticated;

-- 4. Aviso de item sem projeto com responsável -------------------------------
CREATE OR REPLACE FUNCTION public.notify_inbox_assignee()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.assignee_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.assignee_id IS NOT DISTINCT FROM OLD.assignee_id THEN
    RETURN NEW;
  END IF;
  -- Quem anota um item para si mesmo não precisa de aviso (o do planning vale sempre).
  IF NEW.source <> 'planning' AND NEW.assignee_id IS NOT DISTINCT FROM auth.uid() THEN
    RETURN NEW;
  END IF;
  PERFORM public.notify_person(
    NEW.assignee_id,
    'inbox_assigned',
    'Atividade sem projeto para você: ' || NEW.title,
    CASE WHEN NEW.source = 'planning' AND NEW.planning_week IS NOT NULL
         THEN 'Veio do planning da semana ' || public.planning_week_label(NEW.planning_week) || '. '
         ELSE '' END
      || 'Está no Backlog sem projeto: escolha o projeto dela.',
    NULL,
    NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS inbox_items_notify_trg ON public.inbox_items;
CREATE TRIGGER inbox_items_notify_trg
  AFTER INSERT OR UPDATE OF assignee_id ON public.inbox_items
  FOR EACH ROW EXECUTE FUNCTION public.notify_inbox_assignee();

-- 5. Mandar para projeto: os avisos do item passam a abrir a tarefa ----------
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

-- 6. Minhas atividades no planning em preparação -----------------------------
CREATE OR REPLACE FUNCTION public.my_planned_drafts()
RETURNS TABLE (
  id uuid,
  planning_id uuid,
  week_start date,
  week_end date,
  kind text,
  task_id uuid,
  title text,
  project_id uuid,
  project_name text,
  estimated_minutes integer,
  priority text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT d.id, p.id, p.week_start, p.week_end, d.kind, d.task_id, d.title,
         d.project_id, pj.name, d.estimated_minutes, d.priority
    FROM public.planning_drafts d
    JOIN public.weekly_plannings p ON p.id = d.planning_id
    LEFT JOIN public.projects pj ON pj.id = d.project_id
   WHERE p.status = 'preparing'
     AND d.decision = 'include'
     AND auth.uid() IS NOT NULL
     AND d.assignee_id = auth.uid()
   ORDER BY pj.name NULLS LAST, d.created_at;
$$;

REVOKE ALL ON FUNCTION public.my_planned_drafts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_planned_drafts() TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Conferência: as 4 linhas devem mostrar "ok".
SELECT 'inbox_item_id' AS item,
       CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
                          WHERE table_schema = 'public' AND table_name = 'notifications'
                            AND column_name = 'inbox_item_id') THEN 'ok' ELSE 'faltando' END AS status
UNION ALL
SELECT 'notify_person',
       CASE WHEN to_regprocedure('public.notify_person(uuid, text, text, text, uuid, uuid)') IS NOT NULL THEN 'ok' ELSE 'faltando' END
UNION ALL
SELECT 'aviso do backlog',
       CASE WHEN EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'inbox_items_notify_trg') THEN 'ok' ELSE 'faltando' END
UNION ALL
SELECT 'my_planned_drafts',
       CASE WHEN to_regprocedure('public.my_planned_drafts()') IS NOT NULL THEN 'ok' ELSE 'faltando' END;
