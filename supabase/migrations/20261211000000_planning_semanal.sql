-- Planning semanal (Etapa 1C).
--
--   1. weekly_plannings: um planning por semana (segunda a sexta).
--        preparing → o Admin está montando (só um por vez);
--        active    → finalizado: a sprint da semana existe e as pessoas foram avisadas;
--        closed    → fechado quando o planning seguinte é finalizado.
--   2. planning_drafts: as atividades do planning enquanto ele é montado.
--        new       → tarefa nova (vira tarefa ao finalizar);
--        existing  → tarefa que já existe no backlog de um projeto (puxada);
--        carryover → pendência da semana anterior: decision = include (vem para esta
--                    semana) ou backlog (volta para o backlog do projeto).
--   3. planning_capacity: horas de uma pessoa só nesta semana (férias, folga). Sem linha,
--      vale a jornada do perfil menos os feriados da semana.
--   4. Funções (só Admin): start_planning, sync_planning_carryover, finalize_planning.
--      Finalizar é tudo ou nada: cria a sprint da semana (sprint da equipe), cria e puxa
--      as tarefas, fecha a semana anterior e avisa cada pessoa.
--   5. "Não planejada": numa sprint de planning, conta como entrou depois (selo) toda tarefa
--      que entrar DEPOIS de finalizar. Nas outras sprints, a regra de sempre (depois do
--      primeiro dia). Pendência puxada da semana anterior não conta.
--   6. Aviso novo: planning_week ("Sua semana: N tarefas, ~Xh"), que vai por e-mail pelo
--      mesmo fluxo dos outros avisos.
--
-- Depende de 20261208000000_sprints_equipe.sql e 20261210000000_jornada_pessoas.sql.
-- Rollback em supabase/rollbacks/20261211000000_planning_semanal_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Tabelas
-- ============================================================

CREATE TABLE IF NOT EXISTS public.weekly_plannings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start date NOT NULL UNIQUE CHECK (extract(isodow FROM week_start) = 1),
  week_end date NOT NULL,
  days_off smallint[] NOT NULL DEFAULT '{}' CHECK (days_off <@ '{1,2,3,4,5,6,7}'::smallint[]),
  status text NOT NULL DEFAULT 'preparing' CHECK (status IN ('preparing', 'active', 'closed')),
  notes text,
  sprint_id uuid REFERENCES public.sprints(id) ON DELETE SET NULL,
  previous_planning_id uuid REFERENCES public.weekly_plannings(id) ON DELETE SET NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  finalized_at timestamptz,
  finalized_by uuid,
  closed_at timestamptz,
  CHECK (week_end = week_start + 4)
);

COMMENT ON TABLE public.weekly_plannings IS
  'Planning semanal: um por semana. Só Admin. A sprint da semana é criada ao finalizar.';
COMMENT ON COLUMN public.weekly_plannings.days_off IS
  'Feriados / dias sem trabalho da semana (ISO: 1 = segunda). Saem da carga de todos.';

-- Só um planning em preparação por vez.
CREATE UNIQUE INDEX IF NOT EXISTS weekly_plannings_one_preparing_idx
  ON public.weekly_plannings (status) WHERE status = 'preparing';
CREATE INDEX IF NOT EXISTS weekly_plannings_sprint_idx ON public.weekly_plannings (sprint_id);

CREATE TABLE IF NOT EXISTS public.planning_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  planning_id uuid NOT NULL REFERENCES public.weekly_plannings(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'new' CHECK (kind IN ('new', 'existing', 'carryover')),
  task_id uuid REFERENCES public.roadmap_items(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '',
  description text,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  assignee_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  estimated_minutes integer CHECK (estimated_minutes IS NULL OR estimated_minutes >= 0),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  task_type text,
  decision text NOT NULL DEFAULT 'include' CHECK (decision IN ('include', 'backlog')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'new') = (task_id IS NULL))
);

COMMENT ON TABLE public.planning_drafts IS
  'Atividades do planning em montagem (novas, puxadas do backlog e pendências da semana anterior).';

CREATE INDEX IF NOT EXISTS planning_drafts_planning_idx ON public.planning_drafts (planning_id);
CREATE UNIQUE INDEX IF NOT EXISTS planning_drafts_task_idx
  ON public.planning_drafts (planning_id, task_id) WHERE task_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.planning_capacity (
  planning_id uuid NOT NULL REFERENCES public.weekly_plannings(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  available_minutes integer NOT NULL CHECK (available_minutes BETWEEN 0 AND 5040),
  note text,
  PRIMARY KEY (planning_id, user_id)
);

COMMENT ON TABLE public.planning_capacity IS
  'Horas de uma pessoa só nesta semana (férias, folga). Sem linha: jornada do perfil menos feriados.';

CREATE OR REPLACE FUNCTION public.touch_planning_draft()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS planning_drafts_touch_trg ON public.planning_drafts;
CREATE TRIGGER planning_drafts_touch_trg
  BEFORE UPDATE ON public.planning_drafts
  FOR EACH ROW EXECUTE FUNCTION public.touch_planning_draft();

-- Rascunho só muda enquanto o planning está em preparação.
CREATE OR REPLACE FUNCTION public.guard_planning_open()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pid uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.planning_id ELSE NEW.planning_id END;
BEGIN
  -- Apagar o planning inteiro (cascata) é permitido.
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM public.weekly_plannings WHERE id = pid) THEN
    RETURN OLD;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.weekly_plannings WHERE id = pid AND status = 'preparing') THEN
    RAISE EXCEPTION 'Este planning já foi finalizado e não muda mais.' USING ERRCODE = '23514';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS planning_drafts_open_trg ON public.planning_drafts;
CREATE TRIGGER planning_drafts_open_trg
  BEFORE INSERT OR UPDATE OR DELETE ON public.planning_drafts
  FOR EACH ROW EXECUTE FUNCTION public.guard_planning_open();

DROP TRIGGER IF EXISTS planning_capacity_open_trg ON public.planning_capacity;
CREATE TRIGGER planning_capacity_open_trg
  BEFORE INSERT OR UPDATE OR DELETE ON public.planning_capacity
  FOR EACH ROW EXECUTE FUNCTION public.guard_planning_open();

-- ============================================================
-- 2. Acesso: só Admin (as funções abaixo também conferem)
-- ============================================================

ALTER TABLE public.weekly_plannings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planning_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planning_capacity ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read plannings" ON public.weekly_plannings;
CREATE POLICY "Admins read plannings" ON public.weekly_plannings FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins update plannings" ON public.weekly_plannings;
CREATE POLICY "Admins update plannings" ON public.weekly_plannings FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'admin') AND status = 'preparing')
WITH CHECK (public.has_role(auth.uid(), 'admin') AND status = 'preparing');

DROP POLICY IF EXISTS "Admins delete preparing plannings" ON public.weekly_plannings;
CREATE POLICY "Admins delete preparing plannings" ON public.weekly_plannings FOR DELETE TO authenticated
USING (public.has_role(auth.uid(), 'admin') AND status = 'preparing');

REVOKE ALL ON public.weekly_plannings FROM authenticated, anon;
GRANT SELECT, DELETE ON public.weekly_plannings TO authenticated;
GRANT UPDATE (days_off, notes) ON public.weekly_plannings TO authenticated;
GRANT ALL ON public.weekly_plannings TO service_role;

DROP POLICY IF EXISTS "Admins manage planning drafts" ON public.planning_drafts;
CREATE POLICY "Admins manage planning drafts" ON public.planning_drafts FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

REVOKE ALL ON public.planning_drafts FROM authenticated, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.planning_drafts TO authenticated;
GRANT ALL ON public.planning_drafts TO service_role;

DROP POLICY IF EXISTS "Admins manage planning capacity" ON public.planning_capacity;
CREATE POLICY "Admins manage planning capacity" ON public.planning_capacity FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

REVOKE ALL ON public.planning_capacity FROM authenticated, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.planning_capacity TO authenticated;
GRANT ALL ON public.planning_capacity TO service_role;

-- ============================================================
-- 3. Aviso novo e texto de minutos
-- ============================================================

-- Tira a regra antiga de tipos, qualquer que seja o nome dela no banco.
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'public.notifications'::regclass AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%impediment_person%'
  LOOP
    EXECUTE format('ALTER TABLE public.notifications DROP CONSTRAINT %I', c.conname);
  END LOOP;
END;
$$;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('impediment_person', 'demand_assigned', 'linked_task', 'impediment_resolved', 'planning_week'));

-- "45 min", "8h", "18h 30min" (igual ao app).
CREATE OR REPLACE FUNCTION public.format_minutes_pt(_minutes integer)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN coalesce(_minutes, 0) < 60 THEN coalesce(_minutes, 0) || ' min'
    WHEN _minutes % 60 = 0 THEN (_minutes / 60) || 'h'
    ELSE (_minutes / 60) || 'h ' || (_minutes % 60) || 'min'
  END;
$$;

-- "07/12 a 11/12"
CREATE OR REPLACE FUNCTION public.planning_week_label(_start date)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT to_char(_start, 'DD/MM') || ' a ' || to_char(_start + 4, 'DD/MM');
$$;

-- ============================================================
-- 4. "Não planejada": regra nova para as sprints de planning
--    (cópia de track_roadmap_item de 20261202000000_impedimentos.sql; só o bloco
--    "Escopo" mudou)
-- ============================================================

CREATE OR REPLACE FUNCTION public.track_roadmap_item()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  sprint_start date;
  plan_finalized timestamptz;
  is_planning boolean;
  today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  -- Número dentro do projeto (trocar de projeto dá um número novo no projeto de destino)
  IF NEW.project_id IS NULL THEN
    NEW.task_number := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.project_id IS NOT DISTINCT FROM OLD.project_id AND OLD.task_number IS NOT NULL THEN
    NEW.task_number := OLD.task_number;
  ELSE
    INSERT INTO public.project_task_counters AS c (project_id, last_number)
    VALUES (NEW.project_id, 1)
    ON CONFLICT (project_id) DO UPDATE SET last_number = c.last_number + 1
    RETURNING c.last_number INTO NEW.task_number;
  END IF;

  -- Datas do fluxo
  IF TG_OP = 'INSERT' THEN
    NEW.status_changed_at := now();
    NEW.started_at := CASE WHEN NEW.status NOT IN ('backlog', 'blocked') THEN now() END;
    NEW.completed_at := CASE WHEN NEW.status = 'done' THEN now() END;
    NEW.carry_over_count := 0;
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.status_changed_at := now();
    NEW.started_at := coalesce(OLD.started_at, CASE WHEN NEW.status NOT IN ('backlog', 'blocked') THEN now() END);
    NEW.completed_at := CASE WHEN NEW.status = 'done' THEN now() END;
  ELSE
    NEW.status_changed_at := OLD.status_changed_at;
    NEW.started_at := OLD.started_at;
    NEW.completed_at := OLD.completed_at;
  END IF;

  -- Escopo: entrou na sprint depois do combinado? (sobra de outra sprint não conta)
  --   sprint de planning → depois de finalizar o planning ("Não planejada");
  --   outras sprints     → depois do dia de início.
  IF NEW.sprint_id IS NULL THEN
    NEW.added_after_sprint_start := false;
  ELSIF TG_OP = 'INSERT' OR NEW.sprint_id IS DISTINCT FROM OLD.sprint_id THEN
    IF TG_OP = 'UPDATE' AND NEW.carry_over_count > OLD.carry_over_count THEN
      NEW.added_after_sprint_start := false;
    ELSE
      SELECT true, p.finalized_at INTO is_planning, plan_finalized
        FROM public.weekly_plannings p WHERE p.sprint_id = NEW.sprint_id;
      IF coalesce(is_planning, false) THEN
        NEW.added_after_sprint_start := plan_finalized IS NOT NULL;
      ELSE
        SELECT s.start_date INTO sprint_start FROM public.sprints s WHERE s.id = NEW.sprint_id;
        NEW.added_after_sprint_start := coalesce(today > sprint_start, false);
      END IF;
    END IF;
  ELSE
    NEW.added_after_sprint_start := OLD.added_after_sprint_start;
  END IF;

  RETURN NEW;
END;
$$;

-- ============================================================
-- 5. Funções do planning
-- ============================================================

CREATE OR REPLACE FUNCTION public.assert_admin()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Só o Admin pode mexer no planning.' USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_admin() FROM PUBLIC, anon, authenticated;

-- Pendências da semana anterior: deixa a lista igual às tarefas abertas da sprint dela.
-- Mantém a decisão (esta semana / backlog) do que já estava na lista.
CREATE OR REPLACE FUNCTION public.sync_planning_carryover(_planning_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.weekly_plannings%ROWTYPE;
  prev_sprint uuid;
  n integer;
BEGIN
  PERFORM public.assert_admin();
  SELECT * INTO p FROM public.weekly_plannings WHERE id = _planning_id;
  IF NOT FOUND OR p.status <> 'preparing' THEN
    RAISE EXCEPTION 'Planning em preparação não encontrado.' USING ERRCODE = 'P0002';
  END IF;

  SELECT sprint_id INTO prev_sprint FROM public.weekly_plannings WHERE id = p.previous_planning_id;

  DELETE FROM public.planning_drafts d
   WHERE d.planning_id = _planning_id AND d.kind = 'carryover'
     AND NOT EXISTS (
       SELECT 1 FROM public.roadmap_items r
        WHERE r.id = d.task_id AND r.sprint_id IS NOT DISTINCT FROM prev_sprint AND r.status <> 'done'
     );

  IF prev_sprint IS NOT NULL THEN
    INSERT INTO public.planning_drafts
      (planning_id, kind, task_id, title, description, project_id, assignee_id, estimated_minutes, priority, task_type)
    SELECT _planning_id, 'carryover', r.id, r.title, r.description, r.project_id, r.assignee_id,
           r.estimated_minutes,
           CASE WHEN r.priority IN ('low', 'medium', 'high', 'critical') THEN r.priority ELSE 'medium' END,
           r.task_type
      FROM public.roadmap_items r
     WHERE r.sprint_id = prev_sprint AND r.status <> 'done'
    ON CONFLICT (planning_id, task_id) WHERE task_id IS NOT NULL DO NOTHING;
  END IF;

  SELECT count(*) INTO n FROM public.planning_drafts WHERE planning_id = _planning_id AND kind = 'carryover';
  RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_planning_carryover(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_planning_carryover(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.start_planning(_week_start date, _days_off smallint[] DEFAULT '{}')
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_id uuid;
  prev uuid;
  this_monday date := date_trunc('week', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;
BEGIN
  PERFORM public.assert_admin();
  IF _week_start IS NULL OR extract(isodow FROM _week_start) <> 1 THEN
    RAISE EXCEPTION 'A semana do planning começa numa segunda-feira.' USING ERRCODE = '23514';
  END IF;
  IF _week_start < this_monday THEN
    RAISE EXCEPTION 'Não dá para planejar uma semana que já passou.' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.weekly_plannings WHERE status = 'preparing') THEN
    RAISE EXCEPTION 'Já existe um planning em preparação. Finalize ou exclua antes de começar outro.' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.weekly_plannings WHERE week_start = _week_start) THEN
    RAISE EXCEPTION 'A semana de % já tem planning.', public.planning_week_label(_week_start) USING ERRCODE = '23514';
  END IF;

  -- Semana anterior = o planning em andamento mais recente, de uma semana anterior a esta.
  SELECT id INTO prev FROM public.weekly_plannings
   WHERE status = 'active' AND week_start < _week_start
   ORDER BY week_start DESC LIMIT 1;

  INSERT INTO public.weekly_plannings (week_start, week_end, days_off, previous_planning_id, created_by)
  VALUES (_week_start, _week_start + 4,
          (SELECT coalesce(array_agg(DISTINCT d ORDER BY d), '{}') FROM unnest(coalesce(_days_off, '{}')) d),
          prev, auth.uid())
  RETURNING id INTO new_id;

  PERFORM public.sync_planning_carryover(new_id);
  RETURN new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.start_planning(date, smallint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_planning(date, smallint[]) TO authenticated;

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
  d record;
  label text;
  bad integer;
  project_ids uuid[];
  new_sprint uuid;
  n_created integer := 0;
  n_pulled integer := 0;
  n_carried integer := 0;
  n_backlog integer := 0;
  n_notified integer := 0;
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
     AND (project_id IS NULL OR assignee_id IS NULL OR char_length(btrim(title)) < 2);
  IF bad > 0 THEN
    RAISE EXCEPTION '% atividade(s) sem título, projeto ou responsável. Complete antes de finalizar.', bad
      USING ERRCODE = '23514';
  END IF;

  SELECT count(*) INTO bad FROM public.planning_drafts d
   WHERE d.planning_id = _planning_id AND d.decision = 'include'
     AND NOT public.is_project_member(d.project_id, d.assignee_id);
  IF bad > 0 THEN
    RAISE EXCEPTION '% atividade(s) com responsável que não participa do projeto.', bad USING ERRCODE = '23514';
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
      FOR d IN
        SELECT * FROM public.planning_drafts
         WHERE planning_id = _planning_id AND kind = 'carryover' AND decision = 'include'
      LOOP
        UPDATE public.roadmap_items
           SET sprint_id = new_sprint,
               carry_over_count = carry_over_count + 1,
               assignee_id = d.assignee_id,
               estimated_minutes = coalesce(d.estimated_minutes, estimated_minutes),
               priority = d.priority
         WHERE id = d.task_id AND sprint_id = prev.sprint_id AND status <> 'done';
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
  FOR d IN
    SELECT * FROM public.planning_drafts WHERE planning_id = _planning_id AND kind = 'existing'
  LOOP
    UPDATE public.roadmap_items
       SET sprint_id = new_sprint,
           assignee_id = d.assignee_id,
           estimated_minutes = coalesce(d.estimated_minutes, estimated_minutes),
           priority = d.priority
     WHERE id = d.task_id;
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

  -- 6. Aviso para cada pessoa
  FOR person IN
    SELECT assignee_id, count(*) AS n, coalesce(sum(estimated_minutes), 0)::int AS minutes
      FROM public.roadmap_items
     WHERE sprint_id = new_sprint AND assignee_id IS NOT NULL
     GROUP BY assignee_id
  LOOP
    PERFORM public.notify_user(
      person.assignee_id,
      'planning_week',
      'Sua semana: ' || person.n || CASE WHEN person.n = 1 THEN ' tarefa' ELSE ' tarefas' END
        || CASE WHEN person.minutes > 0 THEN ', ~' || public.format_minutes_pt(person.minutes) ELSE '' END,
      'Planning da semana ' || label || '. Veja suas tarefas em Minhas tarefas ou no quadro da sprint.',
      NULL);
    n_notified := n_notified + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'sprint_id', new_sprint,
    'created', n_created,
    'pulled', n_pulled,
    'carried', n_carried,
    'to_backlog', n_backlog,
    'people', n_notified);
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_planning(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalize_planning(uuid) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
