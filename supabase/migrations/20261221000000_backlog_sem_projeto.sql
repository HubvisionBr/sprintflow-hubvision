-- Backlog sem projeto + Trocar semana do planning + Excluir usuário sem perder dados.
--
--   1. Tabela inbox_items ("Backlog sem projeto"): atividades que ainda não têm projeto.
--      Todo mundo logado vê e pode criar. Editar/excluir: quem criou ou Admin.
--      Não são tarefas: só viram tarefa (com código, ex. PC-15) quando ganham projeto.
--   2. send_drafts_to_inbox: no planning (Admin), manda atividades novas para o Backlog sem
--      projeto (saem do planning e não travam o Finalizar).
--   3. move_inbox_item_to_project: qualquer pessoa manda um item para um projeto de que
--      participa (dona, membro ou Admin). Vira tarefa no backlog do projeto. Se o responsável
--      não é do projeto, entra na equipe (mesma regra do Finalizar planning).
--   4. create_project_from_inbox: qualquer pessoa cria um projeto com itens escolhidos.
--   5. pull_inbox_to_planning: Admin puxa itens para o planning em preparação.
--   6. move_planning_week: Admin troca a semana de um planning em preparação.
--   7. transfer_user_data: antes de excluir uma conta, o que ela criou/tem passa para outra
--      (usada pela função admin-users; só o servidor chama).
--
-- Rollback em supabase/rollbacks/20261221000000_backlog_sem_projeto_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Backlog sem projeto
-- ============================================================

CREATE TABLE IF NOT EXISTS public.inbox_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 200),
  description text,
  assignee_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  estimated_minutes integer CHECK (estimated_minutes IS NULL OR estimated_minutes >= 0),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  task_type text,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'planning')),
  planning_id uuid REFERENCES public.weekly_plannings(id) ON DELETE SET NULL,
  planning_week date,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.inbox_items IS
  'Backlog sem projeto: atividades sem projeto. Todos veem; viram tarefa ao ganhar projeto.';
COMMENT ON COLUMN public.inbox_items.planning_week IS 'Semana do planning de onde veio (fica mesmo se o planning for excluído).';

CREATE INDEX IF NOT EXISTS inbox_items_created_idx ON public.inbox_items (created_at DESC);

CREATE OR REPLACE FUNCTION public.touch_inbox_item()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS inbox_items_touch_trg ON public.inbox_items;
CREATE TRIGGER inbox_items_touch_trg
  BEFORE UPDATE ON public.inbox_items
  FOR EACH ROW EXECUTE FUNCTION public.touch_inbox_item();

ALTER TABLE public.inbox_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS inbox_items_select ON public.inbox_items;
CREATE POLICY inbox_items_select ON public.inbox_items
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS inbox_items_insert ON public.inbox_items;
CREATE POLICY inbox_items_insert ON public.inbox_items
  FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS inbox_items_update ON public.inbox_items;
CREATE POLICY inbox_items_update ON public.inbox_items
  FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (created_by = auth.uid() OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS inbox_items_delete ON public.inbox_items;
CREATE POLICY inbox_items_delete ON public.inbox_items
  FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR public.has_role(auth.uid(), 'admin'));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.inbox_items TO authenticated;

-- Quem pode mandar itens para um projeto: Admin, dono ou membro.
CREATE OR REPLACE FUNCTION public.can_use_project(_project_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _user_id IS NOT NULL AND (
    public.has_role(_user_id, 'admin')
    OR EXISTS (SELECT 1 FROM public.projects WHERE id = _project_id AND user_id = _user_id)
    OR public.is_project_member(_project_id, _user_id)
  )
$$;

REVOKE ALL ON FUNCTION public.can_use_project(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_use_project(uuid, uuid) TO authenticated;

-- ============================================================
-- 2. Planning -> Backlog sem projeto (Admin)
-- ============================================================

CREATE OR REPLACE FUNCTION public.send_drafts_to_inbox(_draft_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  n integer;
BEGIN
  PERFORM public.assert_admin();

  INSERT INTO public.inbox_items
    (title, description, assignee_id, estimated_minutes, priority, task_type, source, planning_id, planning_week, created_by)
  SELECT CASE WHEN char_length(btrim(d.title)) >= 2 THEN left(btrim(d.title), 200) ELSE 'Atividade sem título' END,
         nullif(btrim(coalesce(d.description, '')), ''),
         d.assignee_id, d.estimated_minutes, d.priority, d.task_type, 'planning', d.planning_id, p.week_start, auth.uid()
    FROM public.planning_drafts d
    JOIN public.weekly_plannings p ON p.id = d.planning_id
   WHERE d.id = ANY(_draft_ids) AND d.kind = 'new' AND p.status = 'preparing'
   ORDER BY d.created_at;
  GET DIAGNOSTICS n = ROW_COUNT;

  DELETE FROM public.planning_drafts d
   USING public.weekly_plannings p
   WHERE p.id = d.planning_id AND d.id = ANY(_draft_ids) AND d.kind = 'new' AND p.status = 'preparing';

  RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION public.send_drafts_to_inbox(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_drafts_to_inbox(uuid[]) TO authenticated;

-- ============================================================
-- 3. Backlog sem projeto -> projeto (qualquer pessoa do projeto)
-- ============================================================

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

  DELETE FROM public.inbox_items WHERE id = _item_id;
  RETURN new_task;
END;
$$;

REVOKE ALL ON FUNCTION public.move_inbox_item_to_project(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.move_inbox_item_to_project(uuid, uuid) TO authenticated;

-- ============================================================
-- 4. Criar projeto com itens do Backlog sem projeto (qualquer pessoa)
-- ============================================================

CREATE OR REPLACE FUNCTION public.create_project_from_inbox(_name text, _description text, _item_ids uuid[])
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_project uuid;
  item uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Entre na plataforma para continuar.' USING ERRCODE = '42501';
  END IF;
  IF char_length(btrim(coalesce(_name, ''))) < 2 OR char_length(btrim(_name)) > 100 THEN
    RAISE EXCEPTION 'O nome do projeto precisa ter de 2 a 100 letras.' USING ERRCODE = '23514';
  END IF;
  IF coalesce(cardinality(_item_ids), 0) = 0 THEN
    RAISE EXCEPTION 'Escolha ao menos um item.' USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.projects (name, description, user_id)
  VALUES (btrim(_name), nullif(btrim(coalesce(_description, '')), ''), auth.uid())
  RETURNING id INTO new_project;

  -- Quem cria entra na equipe (aparece nas listas de pessoas do projeto).
  INSERT INTO public.project_members (project_id, user_id) VALUES (new_project, auth.uid())
  ON CONFLICT DO NOTHING;

  FOR item IN
    SELECT id FROM public.inbox_items WHERE id = ANY(_item_ids) ORDER BY created_at
  LOOP
    PERFORM public.move_inbox_item_to_project(item, new_project);
  END LOOP;

  RETURN new_project;
END;
$$;

REVOKE ALL ON FUNCTION public.create_project_from_inbox(text, text, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_project_from_inbox(text, text, uuid[]) TO authenticated;

-- ============================================================
-- 5. Backlog sem projeto -> planning em preparação (Admin)
-- ============================================================

CREATE OR REPLACE FUNCTION public.pull_inbox_to_planning(_item_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p uuid;
  n integer;
BEGIN
  PERFORM public.assert_admin();
  SELECT id INTO p FROM public.weekly_plannings WHERE status = 'preparing';
  IF p IS NULL THEN
    RAISE EXCEPTION 'Nenhum planning em preparação. Inicie um planning antes.' USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.planning_drafts
    (planning_id, kind, title, description, assignee_id, estimated_minutes, priority, task_type)
  SELECT p, 'new', i.title, i.description, i.assignee_id, i.estimated_minutes, i.priority, i.task_type
    FROM public.inbox_items i
   WHERE i.id = ANY(_item_ids)
   ORDER BY i.created_at;
  GET DIAGNOSTICS n = ROW_COUNT;

  DELETE FROM public.inbox_items WHERE id = ANY(_item_ids);
  RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION public.pull_inbox_to_planning(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pull_inbox_to_planning(uuid[]) TO authenticated;

-- ============================================================
-- 6. Trocar a semana do planning em preparação (Admin)
-- ============================================================

CREATE OR REPLACE FUNCTION public.move_planning_week(_planning_id uuid, _week_start date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.weekly_plannings%ROWTYPE;
  prev uuid;
  this_monday date := date_trunc('week', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;
BEGIN
  PERFORM public.assert_admin();
  SELECT * INTO p FROM public.weekly_plannings WHERE id = _planning_id FOR UPDATE;
  IF NOT FOUND OR p.status <> 'preparing' THEN
    RAISE EXCEPTION 'Só dá para trocar a semana de um planning em preparação.' USING ERRCODE = '23514';
  END IF;
  IF _week_start IS NULL OR extract(isodow FROM _week_start) <> 1 THEN
    RAISE EXCEPTION 'A semana do planning começa numa segunda-feira.' USING ERRCODE = '23514';
  END IF;
  IF _week_start < this_monday THEN
    RAISE EXCEPTION 'Não dá para planejar uma semana que já passou.' USING ERRCODE = '23514';
  END IF;
  IF _week_start = p.week_start THEN
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.weekly_plannings WHERE week_start = _week_start AND id <> _planning_id) THEN
    RAISE EXCEPTION 'A semana de % já tem planning.', public.planning_week_label(_week_start) USING ERRCODE = '23514';
  END IF;

  SELECT id INTO prev FROM public.weekly_plannings
   WHERE status = 'active' AND week_start < _week_start AND id <> _planning_id
   ORDER BY week_start DESC LIMIT 1;

  UPDATE public.weekly_plannings
     SET week_start = _week_start, week_end = _week_start + 4, previous_planning_id = prev
   WHERE id = _planning_id;

  -- Pendências da semana anterior acompanham a nova semana.
  PERFORM public.sync_planning_carryover(_planning_id);
END;
$$;

REVOKE ALL ON FUNCTION public.move_planning_week(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.move_planning_week(uuid, date) TO authenticated;

-- ============================================================
-- 7. Excluir usuário sem perder o que ele criou (só o servidor chama)
-- ============================================================
-- No banco, apagar uma conta apaga junto o que ela criou (tarefas, sprints, anexos...).
-- Antes de excluir, toda coluna uuid do schema public com o id da conta passa para _to.
-- Permissões (user_roles) não passam. Linha repetida (ex.: já é membro do mesmo projeto)
-- é descartada.

CREATE OR REPLACE FUNCTION public.transfer_user_data(_from uuid, _to uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  col record;
  r record;
  total integer := 0;
BEGIN
  IF _from IS NULL OR _to IS NULL OR _from = _to THEN
    RAISE EXCEPTION 'Contas inválidas para a transferência.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _to) THEN
    RAISE EXCEPTION 'Conta de destino não encontrada.' USING ERRCODE = 'P0002';
  END IF;

  PERFORM set_config('sprintflow.reason', 'Conta excluída: o que era dela passou para outra conta.', true);
  FOR col IN
    SELECT format('public.%I', c.table_name) AS tabela, c.column_name AS coluna
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
     WHERE c.table_schema = 'public'
       AND c.data_type = 'uuid'
       AND NOT (c.table_name = 'profiles' AND c.column_name = 'id')
       AND c.table_name <> 'user_roles'
  LOOP
    FOR r IN EXECUTE format('SELECT ctid FROM %s WHERE %I = $1', col.tabela, col.coluna) USING _from LOOP
      BEGIN
        EXECUTE format('UPDATE %s SET %I = $1 WHERE ctid = $2', col.tabela, col.coluna) USING _to, r.ctid;
        total := total + 1;
      EXCEPTION WHEN unique_violation THEN
        EXECUTE format('DELETE FROM %s WHERE ctid = $1', col.tabela) USING r.ctid;
      END;
    END LOOP;
  END LOOP;
  PERFORM set_config('sprintflow.reason', '', true);
  RETURN total;
END;
$$;

REVOKE ALL ON FUNCTION public.transfer_user_data(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_user_data(uuid, uuid) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Conferência: as duas colunas precisam vir "ok".
SELECT
  CASE WHEN to_regclass('public.inbox_items') IS NOT NULL THEN 'ok' ELSE 'faltando' END AS backlog_sem_projeto,
  CASE WHEN to_regprocedure('public.move_planning_week(uuid, date)') IS NOT NULL THEN 'ok' ELSE 'faltando' END AS trocar_semana;
