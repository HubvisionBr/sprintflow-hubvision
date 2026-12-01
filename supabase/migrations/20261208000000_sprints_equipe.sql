-- Sprint da equipe: uma sprint com vários projetos (Fase 2 do cadastro de sprints).
--
--   1. sprint_projects: quais projetos participam de cada sprint. As sprints que já existem
--      entram com o projeto delas. sprints.project_id continua existindo como o projeto
--      "principal" (o primeiro), para o que ainda lê essa coluna.
--   2. Acesso: vê e edita a sprint quem é membro de QUALQUER projeto dela (Admin vê tudo).
--      As tarefas continuam com a regra de sempre: cada um só vê as dos seus projetos.
--   3. Funções:
--        create_team_sprint   → cria a sprint com os projetos;
--        set_sprint_projects  → muda os projetos (tarefas abertas de um projeto que sai
--                               voltam para o backlog, com justificativa);
--        delete_sprint        → devolve TODAS as tarefas ao backlog (com justificativa) e
--                               só então exclui; nunca apaga tarefa junto.
--   4. Regras de tarefa: só entra numa sprint de que o projeto dela participa.
--      Tarefa cuja sprint foi excluída volta ao backlog com "A sprint foi excluída".
--   5. Encerrar sprint: a sprint de destino precisa ter ao menos um projeto em comum; as
--      tarefas abertas de projetos que não estão nela voltam ao backlog.
--   6. Visão geral (portfolio_projects): sprints e Health Score contados por projeto, com
--      só as tarefas daquele projeto em cada sprint.
--
-- Depende de 20261207000000_movimentacoes.sql.
-- Rollback em supabase/rollbacks/20261208000000_sprints_equipe_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Projetos da sprint
-- ============================================================

CREATE TABLE IF NOT EXISTS public.sprint_projects (
  sprint_id uuid NOT NULL REFERENCES public.sprints(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (sprint_id, project_id)
);

COMMENT ON TABLE public.sprint_projects IS
  'Projetos que participam de cada sprint (sprint da equipe). Escrita só pelas funções.';

CREATE INDEX IF NOT EXISTS sprint_projects_project_idx ON public.sprint_projects (project_id);

INSERT INTO public.sprint_projects (sprint_id, project_id)
SELECT id, project_id FROM public.sprints WHERE project_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- Sprint criada do jeito antigo (com project_id) entra com esse projeto.
CREATE OR REPLACE FUNCTION public.add_sprint_main_project()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.project_id IS NOT NULL THEN
    INSERT INTO public.sprint_projects (sprint_id, project_id)
    VALUES (NEW.id, NEW.project_id)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.add_sprint_main_project() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sprints_add_main_project_trg ON public.sprints;
CREATE TRIGGER sprints_add_main_project_trg
  AFTER INSERT ON public.sprints
  FOR EACH ROW EXECUTE FUNCTION public.add_sprint_main_project();

-- ============================================================
-- 2. Acesso
-- ============================================================

CREATE OR REPLACE FUNCTION public.can_access_sprint(_sprint_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(_user_id, 'admin')
      OR EXISTS (
        SELECT 1 FROM public.sprint_projects sp
         WHERE sp.sprint_id = _sprint_id AND public.is_project_member(sp.project_id, _user_id)
      )
      -- Projeto principal (vale também no instante da criação, antes de sprint_projects).
      OR EXISTS (
        SELECT 1 FROM public.sprints s
         WHERE s.id = _sprint_id AND s.project_id IS NOT NULL AND public.is_project_member(s.project_id, _user_id)
      )
      OR (
        NOT EXISTS (SELECT 1 FROM public.sprint_projects sp WHERE sp.sprint_id = _sprint_id)
        AND EXISTS (SELECT 1 FROM public.sprints s WHERE s.id = _sprint_id AND s.user_id = _user_id)
      );
$$;

REVOKE ALL ON FUNCTION public.can_access_sprint(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_sprint(uuid, uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Members can view sprints" ON public.sprints;
CREATE POLICY "Members can view sprints" ON public.sprints FOR SELECT TO authenticated
USING (public.can_access_sprint(id, auth.uid()));

DROP POLICY IF EXISTS "Members can update sprints" ON public.sprints;
CREATE POLICY "Members can update sprints" ON public.sprints FOR UPDATE TO authenticated
USING (public.can_access_sprint(id, auth.uid()))
WITH CHECK (public.can_access_sprint(id, auth.uid()));

DROP POLICY IF EXISTS "Members can delete sprints" ON public.sprints;
CREATE POLICY "Members can delete sprints" ON public.sprints FOR DELETE TO authenticated
USING (public.can_access_sprint(id, auth.uid()));

ALTER TABLE public.sprint_projects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members read sprint projects" ON public.sprint_projects;
CREATE POLICY "Members read sprint projects" ON public.sprint_projects FOR SELECT TO authenticated
USING (public.can_access_sprint(sprint_id, auth.uid()));

REVOKE ALL ON public.sprint_projects FROM authenticated;
GRANT SELECT ON public.sprint_projects TO authenticated;
GRANT ALL ON public.sprint_projects TO service_role;

-- Quem pode pôr/tirar um projeto de uma sprint: membro dele, ou Admin.
CREATE OR REPLACE FUNCTION public.assert_project_manageable(_project_id uuid)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.projects%ROWTYPE;
BEGIN
  SELECT * INTO p FROM public.projects WHERE id = _project_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Projeto não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.is_project_member(_project_id, auth.uid())) THEN
    RAISE EXCEPTION 'Você não participa do projeto "%".', p.name USING ERRCODE = '42501';
  END IF;
  IF p.project_type = 'log' THEN
    RAISE EXCEPTION 'O projeto "%" é um diário de atividades e não tem sprints.', p.name USING ERRCODE = '23514';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_project_manageable(uuid) FROM PUBLIC, anon, authenticated;

-- ============================================================
-- 3. Criar, mudar projetos, excluir
-- ============================================================

CREATE OR REPLACE FUNCTION public.create_team_sprint(
  _title text,
  _goal text,
  _start_date date,
  _end_date date,
  _project_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pid uuid;
  new_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501';
  END IF;
  IF char_length(btrim(coalesce(_title, ''))) < 2 THEN
    RAISE EXCEPTION 'Dê um nome para a sprint.' USING ERRCODE = '23514';
  END IF;
  IF _start_date IS NULL OR _end_date IS NULL OR _end_date < _start_date THEN
    RAISE EXCEPTION 'O fim da sprint precisa ser no mesmo dia ou depois do início.' USING ERRCODE = '23514';
  END IF;
  IF coalesce(cardinality(_project_ids), 0) = 0 THEN
    RAISE EXCEPTION 'Escolha ao menos um projeto para a sprint.' USING ERRCODE = '23514';
  END IF;
  FOREACH pid IN ARRAY _project_ids LOOP
    PERFORM public.assert_project_manageable(pid);
  END LOOP;

  INSERT INTO public.sprints (title, goal, start_date, end_date, project_id, user_id, status)
  VALUES (btrim(_title), nullif(btrim(coalesce(_goal, '')), ''), _start_date, _end_date, _project_ids[1], auth.uid(), 'active')
  RETURNING id INTO new_id;

  INSERT INTO public.sprint_projects (sprint_id, project_id)
  SELECT new_id, unnest(_project_ids)
  ON CONFLICT DO NOTHING;

  RETURN new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_team_sprint(text, text, date, date, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_team_sprint(text, text, date, date, uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_sprint_projects(
  _sprint_id uuid,
  _project_ids uuid[],
  _justification text DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s public.sprints%ROWTYPE;
  pid uuid;
  removed uuid[];
  added uuid[];
  moved integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_access_sprint(_sprint_id, auth.uid()) THEN
    RAISE EXCEPTION 'Você não tem acesso a esta sprint.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO s FROM public.sprints WHERE id = _sprint_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sprint não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF s.status = 'completed' OR s.finished_at IS NOT NULL THEN
    RAISE EXCEPTION 'Sprint encerrada não muda de projetos.' USING ERRCODE = '23514';
  END IF;
  IF coalesce(cardinality(_project_ids), 0) = 0 THEN
    RAISE EXCEPTION 'A sprint precisa de ao menos um projeto.' USING ERRCODE = '23514';
  END IF;

  SELECT coalesce(array_agg(project_id), '{}') INTO removed
    FROM public.sprint_projects WHERE sprint_id = _sprint_id AND NOT (project_id = ANY (_project_ids));
  SELECT coalesce(array_agg(x), '{}') INTO added
    FROM unnest(_project_ids) x
   WHERE NOT EXISTS (SELECT 1 FROM public.sprint_projects WHERE sprint_id = _sprint_id AND project_id = x);

  FOREACH pid IN ARRAY removed || added LOOP
    PERFORM public.assert_project_manageable(pid);
  END LOOP;

  -- Tarefas abertas dos projetos que saem voltam para o backlog, com o motivo.
  IF cardinality(removed) > 0 AND EXISTS (
    SELECT 1 FROM public.roadmap_items
     WHERE sprint_id = _sprint_id AND project_id = ANY (removed) AND status <> 'done'
  ) THEN
    IF char_length(btrim(coalesce(_justification, ''))) < 10 THEN
      RAISE EXCEPTION 'Explique por que o projeto sai da sprint: as tarefas abertas dele voltam para o backlog.'
        USING ERRCODE = '23514';
    END IF;
    PERFORM set_config('sprintflow.reason',
      'Projeto retirado da sprint "' || s.title || '": ' || btrim(_justification), true);
    UPDATE public.roadmap_items
       SET sprint_id = NULL
     WHERE sprint_id = _sprint_id AND project_id = ANY (removed) AND status <> 'done';
    GET DIAGNOSTICS moved = ROW_COUNT;
    PERFORM set_config('sprintflow.reason', '', true);
  END IF;

  DELETE FROM public.sprint_projects WHERE sprint_id = _sprint_id AND project_id = ANY (removed);
  INSERT INTO public.sprint_projects (sprint_id, project_id)
  SELECT _sprint_id, unnest(added) ON CONFLICT DO NOTHING;

  -- Projeto principal: continua o mesmo se ainda participa; senão, o primeiro da lista.
  IF s.project_id IS NULL OR s.project_id = ANY (removed) THEN
    UPDATE public.sprints SET project_id = _project_ids[1] WHERE id = _sprint_id;
  END IF;

  RETURN moved;
END;
$$;

REVOKE ALL ON FUNCTION public.set_sprint_projects(uuid, uuid[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_sprint_projects(uuid, uuid[], text) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_sprint(_sprint_id uuid, _justification text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s public.sprints%ROWTYPE;
  moved integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_access_sprint(_sprint_id, auth.uid()) THEN
    RAISE EXCEPTION 'Você não tem acesso a esta sprint.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO s FROM public.sprints WHERE id = _sprint_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sprint não encontrada.' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (SELECT 1 FROM public.roadmap_items WHERE sprint_id = _sprint_id) THEN
    IF char_length(btrim(coalesce(_justification, ''))) < 10 THEN
      RAISE EXCEPTION 'Explique por que a sprint será excluída: as tarefas dela voltam para o backlog.'
        USING ERRCODE = '23514';
    END IF;
    PERFORM set_config('sprintflow.reason',
      'Sprint "' || s.title || '" excluída: ' || btrim(_justification), true);
    UPDATE public.roadmap_items SET sprint_id = NULL WHERE sprint_id = _sprint_id;
    GET DIAGNOSTICS moved = ROW_COUNT;
    PERFORM set_config('sprintflow.reason', '', true);
  END IF;

  DELETE FROM public.sprints WHERE id = _sprint_id;
  RETURN moved;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_sprint(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_sprint(uuid, text) TO authenticated;

-- ============================================================
-- 4. Regra de entrada na sprint (troca a da Fase 1)
-- ============================================================

CREATE OR REPLACE FUNCTION public.guard_sprint_move()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target public.sprints%ROWTYPE;
  today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF NEW.sprint_id IS NOT DISTINCT FROM OLD.sprint_id THEN
    RETURN NEW;
  END IF;

  -- A sprint antiga foi excluída (sobra de exclusão direta): volta ao backlog sem pedir nada.
  IF NEW.sprint_id IS NULL AND OLD.sprint_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.sprints WHERE id = OLD.sprint_id) THEN
    RETURN NEW;
  END IF;

  IF NEW.sprint_id IS NOT NULL THEN
    SELECT * INTO target FROM public.sprints WHERE id = NEW.sprint_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Sprint não encontrada.' USING ERRCODE = 'P0002';
    END IF;
    IF NEW.project_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.sprint_projects WHERE sprint_id = NEW.sprint_id AND project_id = NEW.project_id
    ) THEN
      RAISE EXCEPTION 'O projeto desta tarefa não participa dessa sprint.' USING ERRCODE = '23514';
    END IF;
  END IF;

  -- Sem usuário logado (endpoint de IA, rotinas do banco): aceita e registra como sistema.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.sprint_id IS NOT NULL AND (target.status = 'completed' OR target.finished_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Esta sprint já foi encerrada e não recebe tarefas.' USING ERRCODE = '23514';
  END IF;

  IF public.current_move_reason() IS NULL
     AND (OLD.sprint_id IS NOT NULL OR (NEW.sprint_id IS NOT NULL AND target.start_date <= today)) THEN
    RAISE EXCEPTION 'Explique por que a tarefa está mudando de sprint (use "Mover para outra sprint").'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

-- Registro: troca de sprint sem justificativa porque a sprint foi excluída.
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
    PERFORM public.log_task_event(NEW, 'status', OLD.status, NEW.status);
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
    PERFORM public.log_task_event(NEW, 'minutes', OLD.actual_minutes::text, NEW.actual_minutes::text);
  END IF;
  IF NEW.estimated_minutes IS DISTINCT FROM OLD.estimated_minutes THEN
    PERFORM public.log_task_event(NEW, 'estimate', OLD.estimated_minutes::text, NEW.estimated_minutes::text);
  END IF;
  IF NEW.project_id IS DISTINCT FROM OLD.project_id THEN
    PERFORM public.log_task_event(NEW, 'project', OLD.project_id::text, NEW.project_id::text,
      (SELECT name FROM public.projects WHERE id = OLD.project_id),
      (SELECT name FROM public.projects WHERE id = NEW.project_id));
  END IF;
  RETURN NEW;
END;
$$;

-- ============================================================
-- 5. Encerrar sprint com vários projetos
-- ============================================================

CREATE OR REPLACE FUNCTION public.complete_sprint(
  _sprint_id uuid,
  _destination text DEFAULT 'backlog',
  _target_sprint_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s public.sprints%ROWTYPE;
  open_ids uuid[];
  snap jsonb;
  moved integer := 0;
  sent_back integer := 0;
BEGIN
  -- Roda com permissão total para mover as tarefas de TODOS os projetos da sprint;
  -- por isso confere antes se quem chama pode mexer nela.
  IF auth.uid() IS NULL OR NOT public.can_access_sprint(_sprint_id, auth.uid()) THEN
    RAISE EXCEPTION 'Você não tem acesso a esta sprint.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO s FROM public.sprints WHERE id = _sprint_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sprint não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF s.status = 'completed' THEN
    RAISE EXCEPTION 'Esta sprint já foi encerrada.' USING ERRCODE = '23514';
  END IF;
  IF _destination NOT IN ('next', 'backlog', 'keep') THEN
    RAISE EXCEPTION 'Destino inválido: use next, backlog ou keep.' USING ERRCODE = '22023';
  END IF;
  IF _destination = 'next' THEN
    IF _target_sprint_id IS NULL OR _target_sprint_id = _sprint_id OR NOT EXISTS (
      SELECT 1 FROM public.sprints t
       WHERE t.id = _target_sprint_id
         AND t.status <> 'completed'
         AND EXISTS (
           SELECT 1 FROM public.sprint_projects a
             JOIN public.sprint_projects b ON b.project_id = a.project_id
            WHERE a.sprint_id = _sprint_id AND b.sprint_id = t.id
         )
    ) THEN
      RAISE EXCEPTION 'Escolha uma sprint aberta com ao menos um projeto em comum.' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT coalesce(array_agg(id ORDER BY task_number), '{}')
    INTO open_ids
    FROM public.roadmap_items
   WHERE sprint_id = _sprint_id AND status <> 'done';

  SELECT jsonb_build_object(
           'closed_at', now(),
           'done_count', count(*) FILTER (WHERE status = 'done'),
           'open_count', count(*) FILTER (WHERE status <> 'done'),
           'done_hours', coalesce(sum(actual_hours) FILTER (WHERE status = 'done'), 0),
           'done_minutes', coalesce(sum(actual_minutes) FILTER (WHERE status = 'done'), 0),
           'estimated_hours', coalesce(sum(estimated_hours), 0),
           'estimated_minutes', coalesce(sum(estimated_minutes), 0),
           'added_after_start', count(*) FILTER (WHERE added_after_sprint_start),
           'carried_in', count(*) FILTER (WHERE carry_over_count > 0),
           'open_task_ids', to_jsonb(open_ids),
           'destination', _destination,
           'target_sprint_id', _target_sprint_id
         )
    INTO snap
    FROM public.roadmap_items
   WHERE sprint_id = _sprint_id;

  IF _destination = 'next' AND cardinality(open_ids) > 0 THEN
    PERFORM set_config('sprintflow.reason',
      'Encerramento da sprint "' || s.title || '": tarefa aberta levada para "'
        || public.sprint_label(_target_sprint_id) || '".', true);
    UPDATE public.roadmap_items r
       SET sprint_id = _target_sprint_id,
           carry_over_count = carry_over_count + 1
     WHERE r.id = ANY (open_ids)
       AND EXISTS (SELECT 1 FROM public.sprint_projects sp
                    WHERE sp.sprint_id = _target_sprint_id AND sp.project_id = r.project_id);
    GET DIAGNOSTICS moved = ROW_COUNT;
  END IF;

  IF _destination <> 'keep' AND cardinality(open_ids) > 0 THEN
    -- Destino backlog, ou projetos que não participam da sprint de destino.
    PERFORM set_config('sprintflow.reason',
      'Encerramento da sprint "' || s.title || '": tarefa aberta levada para o backlog do projeto'
        || CASE WHEN _destination = 'next' THEN ' (o projeto não participa da sprint seguinte).' ELSE '.' END, true);
    UPDATE public.roadmap_items
       SET sprint_id = NULL,
           carry_over_count = carry_over_count + 1
     WHERE id = ANY (open_ids) AND sprint_id = _sprint_id;
    GET DIAGNOSTICS sent_back = ROW_COUNT;
    PERFORM set_config('sprintflow.reason', '', true);
  END IF;

  UPDATE public.sprints
     SET status = 'completed',
         finished_at = now(),
         close_snapshot = snap || jsonb_build_object('moved', moved + sent_back, 'to_backlog', sent_back)
   WHERE id = _sprint_id;

  RETURN snap || jsonb_build_object('moved', moved + sent_back, 'to_backlog', sent_back);
END;
$$;

REVOKE ALL ON FUNCTION public.complete_sprint(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_sprint(uuid, text, uuid) TO authenticated;

-- ============================================================
-- 6. Visão geral: sprints e Health Score por projeto
-- ============================================================

DROP FUNCTION IF EXISTS public.portfolio_projects(timestamptz, timestamptz);

CREATE FUNCTION public.portfolio_projects(_from timestamptz DEFAULT NULL, _to timestamptz DEFAULT NULL)
RETURNS TABLE (
  project_id uuid,
  name text,
  status text,
  project_type text,
  created_at timestamptz,
  completed_at timestamptz,
  duration_days integer,
  sprints_total integer,
  sprints_completed integer,
  tasks_total integer,
  tasks_done integer,
  health_score integer,
  health_sprints integer
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
WITH sprint_rates AS (
  SELECT
    sp.project_id,
    s.id,
    COUNT(i.id) AS total,
    COUNT(i.id) FILTER (WHERE i.status = 'done') AS done,
    ROW_NUMBER() OVER (
      PARTITION BY sp.project_id
      ORDER BY COALESCE(s.finished_at, s.end_date::timestamptz) DESC NULLS LAST
    ) AS rn
  FROM public.sprints s
  JOIN public.sprint_projects sp ON sp.sprint_id = s.id
  LEFT JOIN public.roadmap_items i ON i.sprint_id = s.id AND i.project_id = sp.project_id
  WHERE s.status = 'completed' OR s.finished_at IS NOT NULL
  GROUP BY sp.project_id, s.id, s.finished_at, s.end_date
),
health AS (
  SELECT
    sr.project_id,
    COUNT(*)::int AS health_sprints,
    ROUND(AVG(CASE WHEN sr.total > 0 THEN sr.done::numeric / sr.total ELSE 0 END) * 100)::int AS health_score
  FROM sprint_rates sr
  WHERE sr.rn <= 3
  GROUP BY sr.project_id
),
sprint_counts AS (
  SELECT
    sp.project_id,
    COUNT(*)::int AS sprints_total,
    COUNT(*) FILTER (WHERE s.status = 'completed' OR s.finished_at IS NOT NULL)::int AS sprints_completed
  FROM public.sprints s
  JOIN public.sprint_projects sp ON sp.sprint_id = s.id
  GROUP BY sp.project_id
),
task_counts AS (
  SELECT
    i.project_id,
    COUNT(*)::int AS tasks_total,
    COUNT(*) FILTER (
      WHERE i.status = 'done'
        AND (_from IS NULL OR i.updated_at >= _from)
        AND (_to IS NULL OR i.updated_at <= _to)
    )::int AS tasks_done
  FROM public.roadmap_items i
  WHERE i.project_id IS NOT NULL
  GROUP BY i.project_id
)
SELECT
  p.id,
  p.name,
  p.status,
  p.project_type,
  p.created_at,
  CASE WHEN p.status = 'completed' THEN p.updated_at END AS completed_at,
  GREATEST(
    0,
    (EXTRACT(EPOCH FROM (
      COALESCE(CASE WHEN p.status = 'completed' THEN p.updated_at END, now()) - p.created_at
    )) / 86400)
  )::int AS duration_days,
  COALESCE(sc.sprints_total, 0),
  COALESCE(sc.sprints_completed, 0),
  COALESCE(tc.tasks_total, 0),
  COALESCE(tc.tasks_done, 0),
  h.health_score,
  COALESCE(h.health_sprints, 0)
FROM public.projects p
LEFT JOIN sprint_counts sc ON sc.project_id = p.id
LEFT JOIN task_counts tc ON tc.project_id = p.id
LEFT JOIN health h ON h.project_id = p.id;
$$;

REVOKE ALL ON FUNCTION public.portfolio_projects(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portfolio_projects(timestamptz, timestamptz) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
