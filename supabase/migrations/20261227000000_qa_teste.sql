-- Teste (QA): atividades em "Testando" passam pelo QA antes de concluir.
--
--   1. profiles.is_qa: quem é QA (o Admin marca pela função set_user_qa). Ninguém fixo.
--      is_qa(uid): ajuda para as regras e para a tela.
--   2. roadmap_items ganha as colunas qa_* (fila, quem está testando, reprovações, aprovação).
--      Só o banco mexe nelas: um gatilho desfaz qualquer mudança feita fora das funções do QA.
--   3. Entrar em "Testando" exige minutos gastos e coloca a atividade na fila do QA
--      ("waiting"). Sair de "Testando" tira da fila (o histórico fica).
--      "Testando" -> "Concluído" só pelo QA ou Admin (o sistema/endpoint também passa).
--      Concluir vindo de "Testando" não pede os minutos de novo.
--      A trava da semana fechada deixa passar as ações do QA.
--   4. Avisos: 'qa_testing' para os QAs ativos (sem QA ativo, para os Admins),
--      'qa_approved' e 'qa_rejected' para o responsável (sem responsável, para quem criou).
--   5. Funções: list_qa_tasks, qa_start_test, qa_approve, qa_reject, set_user_qa.
--   6. project_card_stats ganha sprint_testing. Hall da Fama: aprovação do QA conta para
--      quem fez a atividade, não para o QA.
--   7. QA enxerga (SELECT) as atividades que já passaram pelo teste, mesmo sem ser membro.
--
-- As atividades que já estão em "Testando" entram na fila sem gerar aviso.
-- Pode rodar mais de uma vez.
-- Rollback em supabase/rollbacks/20261227000000_qa_teste_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Quem é QA
-- ============================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_qa boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.profiles.is_qa IS
  'Pessoa que testa as atividades em "Testando". Só o Admin muda (set_user_qa).';

CREATE OR REPLACE FUNCTION public.is_qa(_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce((SELECT p.is_qa AND coalesce(p.is_active, true)
                     FROM public.profiles p WHERE p.id = _uid), false);
$$;

REVOKE ALL ON FUNCTION public.is_qa(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_qa(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.set_user_qa(_user_id uuid, _is_qa boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Só o Admin pode definir quem é QA.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.profiles SET is_qa = coalesce(_is_qa, false) WHERE id = _user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuário não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object('id', _user_id, 'is_qa', coalesce(_is_qa, false));
END;
$$;

REVOKE ALL ON FUNCTION public.set_user_qa(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_user_qa(uuid, boolean) TO authenticated;

-- ============================================================
-- 2. Colunas do teste
-- ============================================================

ALTER TABLE public.roadmap_items
  ADD COLUMN IF NOT EXISTS qa_state text CHECK (qa_state IN ('waiting', 'testing')),
  ADD COLUMN IF NOT EXISTS qa_entered_at timestamptz,
  ADD COLUMN IF NOT EXISTS qa_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS qa_tester_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS qa_reject_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS qa_last_reject_reason text,
  ADD COLUMN IF NOT EXISTS qa_last_rejected_at timestamptz,
  ADD COLUMN IF NOT EXISTS qa_last_rejected_by uuid,
  ADD COLUMN IF NOT EXISTS qa_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS qa_approved_by uuid;

COMMENT ON COLUMN public.roadmap_items.qa_state IS
  'Fila do QA enquanto status = testing: waiting (aguardando) ou testing (QA testando). Só o banco grava.';

CREATE INDEX IF NOT EXISTS roadmap_items_qa_rejected_idx
  ON public.roadmap_items (qa_last_rejected_at) WHERE qa_last_rejected_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS roadmap_items_qa_approved_idx
  ON public.roadmap_items (qa_approved_at) WHERE qa_approved_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS roadmap_items_testing_idx
  ON public.roadmap_items (qa_entered_at) WHERE status = 'testing';

-- O que já está em "Testando" entra na fila, sem aviso. Gatilhos desligados só aqui:
-- não muda status, então não deve gerar histórico nem mexer em updated_at.
ALTER TABLE public.roadmap_items DISABLE TRIGGER USER;

UPDATE public.roadmap_items
   SET qa_state = 'waiting',
       qa_entered_at = coalesce(status_changed_at, updated_at, now())
 WHERE status = 'testing' AND qa_state IS NULL;

ALTER TABLE public.roadmap_items ENABLE TRIGGER USER;

-- ============================================================
-- 3. Gatilho do teste (BEFORE)
--    O nome "roadmap_item_testing_qa_trg" faz rodar depois de roadmap_item_sync_minutes_trg
--    e antes de track_roadmap_item_trg / validate_roadmap_item_trigger (ordem alfabética).
-- ============================================================

CREATE OR REPLACE FUNCTION public.roadmap_item_qa_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  qa_action boolean := coalesce(current_setting('sprintflow.qa_action', true), '') = 'on';
  me uuid := auth.uid();
BEGIN
  -- Colunas qa_* só mudam pelas funções do QA (ou por este gatilho, logo abaixo).
  IF TG_OP = 'INSERT' THEN
    IF NOT qa_action THEN
      NEW.qa_state := NULL;
      NEW.qa_entered_at := NULL;
      NEW.qa_started_at := NULL;
      NEW.qa_tester_id := NULL;
      NEW.qa_reject_count := 0;
      NEW.qa_last_reject_reason := NULL;
      NEW.qa_last_rejected_at := NULL;
      NEW.qa_last_rejected_by := NULL;
      NEW.qa_approved_at := NULL;
      NEW.qa_approved_by := NULL;
    END IF;
  ELSIF NOT qa_action THEN
    NEW.qa_state := OLD.qa_state;
    NEW.qa_entered_at := OLD.qa_entered_at;
    NEW.qa_started_at := OLD.qa_started_at;
    -- Deixa ir para NULL: é o que o ON DELETE SET NULL do perfil faz.
    IF NEW.qa_tester_id IS NOT NULL THEN
      NEW.qa_tester_id := OLD.qa_tester_id;
    END IF;
    NEW.qa_reject_count := OLD.qa_reject_count;
    NEW.qa_last_reject_reason := OLD.qa_last_reject_reason;
    NEW.qa_last_rejected_at := OLD.qa_last_rejected_at;
    NEW.qa_last_rejected_by := OLD.qa_last_rejected_by;
    NEW.qa_approved_at := OLD.qa_approved_at;
    NEW.qa_approved_by := OLD.qa_approved_by;
  END IF;

  -- Entrou em "Testando": vai para a fila do QA.
  IF NEW.status = 'testing' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'testing') THEN
    NEW.qa_state := 'waiting';
    NEW.qa_entered_at := now();
    NEW.qa_started_at := NULL;
    NEW.qa_tester_id := NULL;
  END IF;

  -- Saiu de "Testando".
  IF TG_OP = 'UPDATE' AND OLD.status = 'testing' AND NEW.status IS DISTINCT FROM 'testing' THEN
    IF NEW.status = 'done' THEN
      IF NOT (qa_action OR me IS NULL OR public.has_role(me, 'admin') OR public.is_qa(me)) THEN
        RAISE EXCEPTION 'Só o QA ou um Admin aprova atividades em teste.' USING ERRCODE = '42501';
      END IF;
      -- Aprovou arrastando no quadro (Admin/QA): registra a aprovação do mesmo jeito.
      IF NOT qa_action AND me IS NOT NULL THEN
        NEW.qa_approved_at := now();
        NEW.qa_approved_by := me;
      END IF;
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM 'testing' THEN
    NEW.qa_state := NULL;
  ELSIF NEW.qa_state IS NULL THEN
    NEW.qa_state := 'waiting';
    NEW.qa_entered_at := coalesce(NEW.qa_entered_at, now());
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.roadmap_item_qa_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS roadmap_item_testing_qa_trg ON public.roadmap_items;
CREATE TRIGGER roadmap_item_testing_qa_trg
  BEFORE INSERT OR UPDATE ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.roadmap_item_qa_guard();

-- ============================================================
-- 4. Minutos gastos: exigidos ao entrar em "Testando"; concluir vindo de "Testando" não pede
--    de novo (cópia de validate_roadmap_item de 20261201000000_minutos_apontados.sql; só os
--    blocos de "testing" mudaram)
-- ============================================================

CREATE OR REPLACE FUNCTION public.validate_roadmap_item()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    from_testing boolean := TG_OP = 'UPDATE' AND OLD.status = 'testing';
BEGIN
    IF NEW.difficulty_level IS NOT NULL
       AND NEW.difficulty_level NOT IN ('easy', 'medium', 'hard') THEN
        RAISE EXCEPTION 'difficulty_level deve ser easy, medium ou hard';
    END IF;

    IF NEW.task_type IS NOT NULL
       AND NEW.task_type NOT IN ('BE', 'FE', 'DB', 'N8N') THEN
        RAISE EXCEPTION 'task_type deve ser BE, FE, DB ou N8N';
    END IF;

    -- Enviar para teste exige minutos gastos (vale para todos, inclusive IA e n8n).
    IF NEW.status = 'testing' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'testing') THEN
        IF NEW.actual_minutes IS NULL OR NEW.actual_minutes <= 0 THEN
            RAISE EXCEPTION 'Informe quantos minutos foram gastos antes de enviar a tarefa para teste.'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    IF NEW.status = 'done' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'done') THEN
        -- Exige minutos gastos ao concluir (vale para todos, inclusive IA e n8n).
        -- O gatilho de sincronização já converteu horas em minutos antes daqui.
        -- Vindo de "Testando" os minutos já foram pedidos ao enviar para teste
        -- (e as que já estavam em teste antes desta regra precisam poder ser aprovadas).
        IF NOT from_testing AND (NEW.actual_minutes IS NULL OR NEW.actual_minutes <= 0) THEN
            RAISE EXCEPTION 'Informe quantos minutos foram gastos para concluir a tarefa.'
                USING ERRCODE = '23514';
        END IF;

        -- Quem pode concluir. Sem usuário logado (endpoint de IA / service_role) a
        -- chamada já foi autenticada pelo segredo do endpoint.
        -- Vindo de "Testando", quem aprova (QA/Admin) já foi conferido por roadmap_item_qa_guard.
        IF NOT from_testing
           AND auth.uid() IS NOT NULL
           AND NOT public.can_complete_roadmap_item(auth.uid(), NEW.user_id, NEW.assignee_id, NEW.project_id, NEW.sprint_id) THEN
            RAISE EXCEPTION 'Só o criador, o responsável, o dono do projeto ou da sprint, ou um admin pode concluir esta tarefa.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

-- ============================================================
-- 5. Semana fechada deixa passar as ações do QA
--    (cópia de guard_closed_week de 20261212000000_minha_semana_trava.sql; só o bloco
--    "Ação do QA" é novo)
-- ============================================================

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

  -- Ação do QA (aprovar/reprovar pelas funções do teste): passa.
  IF TG_OP = 'UPDATE' AND coalesce(current_setting('sprintflow.qa_action', true), '') = 'on' THEN
    RETURN NEW;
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

-- ============================================================
-- 6. Avisos
-- ============================================================

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('impediment_person', 'demand_assigned', 'linked_task', 'impediment_resolved',
                  'planning_week', 'planning_task', 'inbox_assigned',
                  'qa_testing', 'qa_approved', 'qa_rejected'));

-- Entrou em "Testando" -> avisa os QAs ativos (sem nenhum, os Admins).
-- "Testando" -> "Concluído" -> avisa o responsável (sem responsável, quem criou).
-- notify_user pula quem fez a ação e contas desativadas.
CREATE OR REPLACE FUNCTION public.notify_qa_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  proj text;
  body text;
  q record;
BEGIN
  IF NEW.status = 'testing' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'testing') THEN
    SELECT name INTO proj FROM public.projects WHERE id = NEW.project_id;
    body := coalesce(proj, 'Sem projeto') || ' · enviada por ' || public.person_short_name(auth.uid());

    IF EXISTS (SELECT 1 FROM public.profiles WHERE is_qa AND coalesce(is_active, true)) THEN
      FOR q IN SELECT id FROM public.profiles WHERE is_qa AND coalesce(is_active, true) LOOP
        PERFORM public.notify_user(q.id, 'qa_testing', 'Para testar: ' || NEW.title, body, NEW.id);
      END LOOP;
    ELSE
      FOR q IN SELECT DISTINCT ur.user_id AS id
                 FROM public.user_roles ur
                WHERE ur.role = 'admin' LOOP
        PERFORM public.notify_user(q.id, 'qa_testing', 'Para testar: ' || NEW.title, body, NEW.id);
      END LOOP;
    END IF;

  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'testing' AND NEW.status = 'done' THEN
    PERFORM public.notify_user(
      coalesce(NEW.assignee_id, NEW.user_id), 'qa_approved',
      'Aprovada no teste: ' || NEW.title,
      'Aprovada por ' || public.person_short_name(auth.uid()),
      NEW.id);
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_qa_transition() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS roadmap_item_qa_notify_trg ON public.roadmap_items;
CREATE TRIGGER roadmap_item_qa_notify_trg
  AFTER INSERT OR UPDATE OF status ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.notify_qa_transition();

-- ============================================================
-- 7. Funções do QA
-- ============================================================

-- Confere QA/Admin e trava a atividade, que precisa estar em "Testando".
CREATE OR REPLACE FUNCTION public.qa_lock_testing_item(_item_id uuid)
RETURNS public.roadmap_items
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
  r public.roadmap_items%ROWTYPE;
BEGIN
  IF me IS NULL OR NOT (public.has_role(me, 'admin') OR public.is_qa(me)) THEN
    RAISE EXCEPTION 'Só o QA ou um Admin pode fazer isso.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO r FROM public.roadmap_items WHERE id = _item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Atividade não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF r.status IS DISTINCT FROM 'testing' THEN
    RAISE EXCEPTION 'Esta atividade não está mais em teste.' USING ERRCODE = '23514';
  END IF;
  RETURN r;
END;
$$;

REVOKE ALL ON FUNCTION public.qa_lock_testing_item(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.qa_start_test(_item_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.roadmap_items%ROWTYPE;
BEGIN
  r := public.qa_lock_testing_item(_item_id);

  PERFORM set_config('sprintflow.qa_action', 'on', true);
  UPDATE public.roadmap_items
     SET qa_state = 'testing', qa_started_at = now(), qa_tester_id = auth.uid()
   WHERE id = _item_id;
  PERFORM set_config('sprintflow.qa_action', 'off', true);

  RETURN jsonb_build_object('id', _item_id, 'status', 'testing', 'qa_state', 'testing');
END;
$$;

REVOKE ALL ON FUNCTION public.qa_start_test(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.qa_start_test(uuid) TO authenticated;

-- Aprova: vai para "Concluído". O aviso ao responsável sai pelo gatilho notify_qa_transition.
CREATE OR REPLACE FUNCTION public.qa_approve(_item_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.roadmap_items%ROWTYPE;
BEGIN
  r := public.qa_lock_testing_item(_item_id);

  PERFORM set_config('sprintflow.qa_action', 'on', true);
  UPDATE public.roadmap_items
     SET status = 'done',
         qa_approved_at = now(),
         qa_approved_by = auth.uid(),
         qa_tester_id = coalesce(qa_tester_id, auth.uid())
   WHERE id = _item_id;
  PERFORM set_config('sprintflow.qa_action', 'off', true);

  RETURN jsonb_build_object('id', _item_id, 'status', 'done');
END;
$$;

REVOKE ALL ON FUNCTION public.qa_approve(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.qa_approve(uuid) TO authenticated;

-- Reprova: volta para "Em andamento" com o motivo e avisa o responsável.
CREATE OR REPLACE FUNCTION public.qa_reject(_item_id uuid, _reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.roadmap_items%ROWTYPE;
  reason text := nullif(btrim(coalesce(_reason, '')), '');
BEGIN
  IF reason IS NULL THEN
    RAISE EXCEPTION 'Escreva o motivo da reprovação.' USING ERRCODE = '23514';
  END IF;
  r := public.qa_lock_testing_item(_item_id);

  PERFORM set_config('sprintflow.qa_action', 'on', true);
  UPDATE public.roadmap_items
     SET status = 'in_progress',
         qa_reject_count = qa_reject_count + 1,
         qa_last_reject_reason = left(reason, 2000),
         qa_last_rejected_at = now(),
         qa_last_rejected_by = auth.uid(),
         qa_tester_id = coalesce(qa_tester_id, auth.uid())
   WHERE id = _item_id;
  PERFORM set_config('sprintflow.qa_action', 'off', true);

  PERFORM public.notify_user(
    coalesce(r.assignee_id, r.user_id), 'qa_rejected',
    'Reprovada no teste: ' || r.title, reason, _item_id);

  RETURN jsonb_build_object('id', _item_id, 'status', 'in_progress');
END;
$$;

REVOKE ALL ON FUNCTION public.qa_reject(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.qa_reject(uuid, text) TO authenticated;

-- Quadro do Teste, para todos os logados: em teste (aguardando / testando) e, dos últimos
-- 30 dias, as reprovadas que ainda não voltaram e as aprovadas.
CREATE OR REPLACE FUNCTION public.list_qa_tasks()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
  admin boolean;
  qa boolean;
BEGIN
  IF me IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;
  admin := public.has_role(me, 'admin');
  qa := public.is_qa(me);

  RETURN coalesce((
    SELECT jsonb_agg((row_to_json(b)::jsonb - 'sort_group' - 'sort_at' - 'project_owner_id')
                     ORDER BY b.sort_group, b.sort_at)
      FROM (
        SELECT x.*,
               (admin OR qa OR x.project_owner_id = me
                 OR (x.project_id IS NOT NULL AND public.is_project_member(x.project_id, me))) AS can_open,
               (admin OR qa) AS can_act
          FROM (
            SELECT t.id, t.task_number, pr.task_prefix,
                   CASE WHEN pr.task_prefix IS NOT NULL AND t.task_number IS NOT NULL
                        THEN pr.task_prefix || '-' || t.task_number END AS code,
                   t.title, t.status, t.kind, t.priority, t.task_type,
                   t.project_id, pr.name AS project_name, pr.user_id AS project_owner_id,
                   t.assignee_id,
                   coalesce(nullif(btrim(pa.display_name), ''), nullif(split_part(pa.email, '@', 1), '')) AS assignee_name,
                   pa.avatar_url AS assignee_avatar_url,
                   t.user_id,
                   coalesce(nullif(btrim(pu.display_name), ''), nullif(split_part(pu.email, '@', 1), '')) AS creator_name,
                   t.qa_state,
                   CASE WHEN t.status = 'testing' THEN coalesce(t.qa_state, 'waiting')
                        WHEN t.status = 'done' THEN 'approved'
                        ELSE 'rejected' END AS qa_column,
                   t.qa_entered_at, t.qa_started_at, t.qa_tester_id,
                   coalesce(nullif(btrim(pt.display_name), ''), nullif(split_part(pt.email, '@', 1), '')) AS qa_tester_name,
                   t.qa_reject_count, t.qa_last_reject_reason, t.qa_last_rejected_at,
                   t.qa_last_rejected_by,
                   coalesce(nullif(btrim(prj.display_name), ''), nullif(split_part(prj.email, '@', 1), '')) AS qa_last_rejected_by_name,
                   t.qa_approved_at, t.qa_approved_by,
                   coalesce(nullif(btrim(pap.display_name), ''), nullif(split_part(pap.email, '@', 1), '')) AS qa_approved_by_name,
                   t.actual_minutes, t.estimated_minutes, t.sprint_id, s.title AS sprint_title,
                   t.created_at, t.status_changed_at, t.completed_at,
                   CASE WHEN admin OR qa OR pr.user_id = me
                             OR (t.project_id IS NOT NULL AND public.is_project_member(t.project_id, me))
                        THEN t.description END AS description,
                   CASE WHEN t.status = 'testing' THEN 0 WHEN t.status = 'done' THEN 2 ELSE 1 END AS sort_group,
                   CASE WHEN t.status = 'testing' THEN extract(epoch FROM coalesce(t.qa_entered_at, t.status_changed_at))
                        WHEN t.status = 'done' THEN -extract(epoch FROM t.qa_approved_at)
                        ELSE -extract(epoch FROM t.qa_last_rejected_at) END AS sort_at
              FROM public.roadmap_items t
              LEFT JOIN public.projects pr ON pr.id = t.project_id
              LEFT JOIN public.profiles pa ON pa.id = t.assignee_id
              LEFT JOIN public.profiles pu ON pu.id = t.user_id
              LEFT JOIN public.profiles pt ON pt.id = t.qa_tester_id
              LEFT JOIN public.profiles prj ON prj.id = t.qa_last_rejected_by
              LEFT JOIN public.profiles pap ON pap.id = t.qa_approved_by
              LEFT JOIN public.sprints s ON s.id = t.sprint_id
             WHERE t.status = 'testing'
                OR (t.status = 'done' AND t.qa_approved_at >= now() - interval '30 days')
                OR (t.status NOT IN ('testing', 'done') AND t.qa_last_rejected_at >= now() - interval '30 days')
             ORDER BY t.status_changed_at DESC
             LIMIT 1000
          ) x
      ) b
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.list_qa_tasks() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_qa_tasks() TO authenticated;

-- ============================================================
-- 8. QA enxerga as atividades que passaram pelo teste (para abrir os detalhes)
-- ============================================================

DROP POLICY IF EXISTS "QA can view tested roadmap items" ON public.roadmap_items;
CREATE POLICY "QA can view tested roadmap items"
  ON public.roadmap_items FOR SELECT TO authenticated
  USING (qa_entered_at IS NOT NULL AND public.is_qa(auth.uid()));

-- ============================================================
-- 9. Números dos cards com "em teste" na sprint
--    (cópia de project_card_stats de 20261225000000_projetos_fixados.sql + sprint_testing)
--    O tipo de retorno muda: precisa apagar e criar de novo.
-- ============================================================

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
  sprint_total integer,
  sprint_testing integer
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
         count(*) FILTER (WHERE rs.id IS NOT NULL AND t.sprint_id = rs.id)::int,
         count(*) FILTER (WHERE rs.id IS NOT NULL AND t.sprint_id = rs.id AND t.status = 'testing')::int
    FROM tasks t
    LEFT JOIN running rs ON rs.project_id = t.project_id
   GROUP BY t.project_id, rs.id, rs.title;
$$;

REVOKE ALL ON FUNCTION public.project_card_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.project_card_stats() TO authenticated;

-- ============================================================
-- 10. Hall da Fama: aprovação do QA conta para quem fez a atividade
--     (cópia de hall_of_fame_data de 20261106000000_hall_of_fame_global.sql; só o "c" mudou:
--     a conclusão "Testando -> Concluído" feita por quem aprovou vira do responsável,
--     ou de quem criou, se não houver responsável)
-- ============================================================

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
    SELECT a.roadmap_item_id,
           CASE WHEN a.from_value = 'testing'
                     AND r.qa_approved_by IS NOT NULL
                     AND a.user_id = r.qa_approved_by
                THEN coalesce(r.assignee_id, r.user_id)
                ELSE a.user_id END AS user_id,
           a.created_at
    FROM public.roadmap_item_activity a
    JOIN t ON t.id = a.roadmap_item_id
    JOIN public.roadmap_items r ON r.id = a.roadmap_item_id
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

COMMIT;

NOTIFY pgrst, 'reload schema';
