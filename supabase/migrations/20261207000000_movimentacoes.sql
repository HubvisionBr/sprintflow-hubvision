-- Movimentações das tarefas (Fase 1 do cadastro de sprints).
--
--   1. task_events: registro de tudo o que acontece com cada tarefa (quem, quando, o quê,
--      de → para e justificativa). Só cresce: o app só lê; ninguém edita nem apaga.
--      Sem chave estrangeira para roadmap_items de propósito: o registro de uma tarefa
--      excluída continua existindo (com o título guardado).
--   2. Gatilho que grava as mudanças: criação, coluna, sprint, responsável, prioridade,
--      prazo, título, descrição, tempo gasto/estimado, projeto e exclusão; e também a
--      abertura e a resolução de impedimentos.
--   3. Trocar de sprint exige justificativa (vale para qualquer caminho com usuário logado):
--        - de uma sprint para outra, ou de volta ao backlog: sempre;
--        - do backlog para uma sprint que já começou: também (mudança de escopo);
--        - do backlog para uma sprint que ainda não começou: livre (planejamento).
--      A justificativa chega por move_task_to_sprint(), que a guarda em
--      sprintflow.reason só durante a transação. A sprint precisa ser do mesmo projeto e
--      não pode estar encerrada. Sem usuário logado (endpoint de IA) a troca é aceita e
--      registrada como "Sistema / IA".
--   4. complete_sprint escreve a justificativa sozinho ao levar as tarefas abertas.
--   5. O histórico que já existia (criação e troca de coluna) é copiado para task_events.
--
-- Depende de 20261204000000_avisos_impedimentos.sql (person_short_name) e de
-- 20261201000000_minutos_apontados.sql (complete_sprint com minutos).
-- Rollback em supabase/rollbacks/20261207000000_movimentacoes_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Registro
-- ============================================================

CREATE TABLE IF NOT EXISTS public.task_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  roadmap_item_id uuid NOT NULL,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  sprint_id uuid,
  task_title text,
  task_number integer,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'app' CHECK (source IN ('app', 'sistema')),
  event_type text NOT NULL CHECK (event_type IN (
    'created', 'status', 'sprint', 'assignee', 'priority', 'due_date', 'title', 'description',
    'minutes', 'estimate', 'project', 'deleted', 'impediment_opened', 'impediment_resolved'
  )),
  from_value text,
  to_value text,
  from_label text,
  to_label text,
  justification text,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.task_events IS
  'Movimentações das tarefas (quem, quando, o quê, de → para, justificativa). Só cresce.';

CREATE INDEX IF NOT EXISTS task_events_created_idx ON public.task_events (created_at DESC);
CREATE INDEX IF NOT EXISTS task_events_item_idx ON public.task_events (roadmap_item_id, created_at DESC);
CREATE INDEX IF NOT EXISTS task_events_project_idx ON public.task_events (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS task_events_user_idx ON public.task_events (user_id, created_at DESC);

ALTER TABLE public.task_events ENABLE ROW LEVEL SECURITY;

-- Admin vê tudo; os demais, os projetos de que participam (e as próprias tarefas sem projeto).
DROP POLICY IF EXISTS "Members read task events" ON public.task_events;
CREATE POLICY "Members read task events"
ON public.task_events FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
  OR (project_id IS NULL AND user_id = auth.uid())
);

REVOKE ALL ON public.task_events FROM authenticated;
GRANT SELECT ON public.task_events TO authenticated;
GRANT ALL ON public.task_events TO service_role;

-- ============================================================
-- 2. Gravação
-- ============================================================

CREATE OR REPLACE FUNCTION public.sprint_label(_sprint_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE WHEN _sprint_id IS NULL THEN 'Backlog do projeto'
              ELSE coalesce((SELECT title FROM public.sprints WHERE id = _sprint_id), 'Sprint excluída') END;
$$;

REVOKE ALL ON FUNCTION public.sprint_label(uuid) FROM PUBLIC, anon, authenticated;

-- Justificativa da transação atual (posta por move_task_to_sprint / complete_sprint).
CREATE OR REPLACE FUNCTION public.current_move_reason()
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT nullif(btrim(coalesce(current_setting('sprintflow.reason', true), '')), '');
$$;

CREATE OR REPLACE FUNCTION public.log_task_event(
  _item public.roadmap_items,
  _type text,
  _from text,
  _to text,
  _from_label text DEFAULT NULL,
  _to_label text DEFAULT NULL,
  _justification text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.task_events (
    roadmap_item_id, project_id, sprint_id, task_title, task_number, user_id, source,
    event_type, from_value, to_value, from_label, to_label, justification
  ) VALUES (
    _item.id, _item.project_id, _item.sprint_id, _item.title, _item.task_number, auth.uid(),
    CASE WHEN auth.uid() IS NULL THEN 'sistema' ELSE 'app' END,
    _type, left(_from, 500), left(_to, 500), left(_from_label, 300), left(_to_label, 300), left(_justification, 1000)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.log_task_event(public.roadmap_items, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;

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
      public.sprint_label(OLD.sprint_id), public.sprint_label(NEW.sprint_id), reason);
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

REVOKE ALL ON FUNCTION public.track_task_events() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS task_events_trg ON public.roadmap_items;
CREATE TRIGGER task_events_trg
  AFTER INSERT OR UPDATE OR DELETE ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.track_task_events();

-- Impedimentos
CREATE OR REPLACE FUNCTION public.track_impediment_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  it public.roadmap_items%ROWTYPE;
BEGIN
  SELECT * INTO it FROM public.roadmap_items WHERE id = NEW.roadmap_item_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'INSERT' THEN
    PERFORM public.log_task_event(it, 'impediment_opened', NULL, NEW.category, NULL, NULL, NEW.justification);
  ELSIF OLD.resolved_at IS NULL AND NEW.resolved_at IS NOT NULL THEN
    PERFORM public.log_task_event(it, 'impediment_resolved', NEW.category, NULL, NULL, NULL, NEW.resolution_note);
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.track_impediment_events() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS task_impediment_events_trg ON public.task_impediments;
CREATE TRIGGER task_impediment_events_trg
  AFTER INSERT OR UPDATE OF resolved_at ON public.task_impediments
  FOR EACH ROW EXECUTE FUNCTION public.track_impediment_events();

-- ============================================================
-- 3. Troca de sprint com justificativa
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

  IF NEW.sprint_id IS NOT NULL THEN
    SELECT * INTO target FROM public.sprints WHERE id = NEW.sprint_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Sprint não encontrada.' USING ERRCODE = 'P0002';
    END IF;
    IF target.project_id IS DISTINCT FROM NEW.project_id THEN
      RAISE EXCEPTION 'A sprint precisa ser do mesmo projeto da tarefa.' USING ERRCODE = '23514';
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

REVOKE ALL ON FUNCTION public.guard_sprint_move() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS roadmap_item_sprint_move_guard_trg ON public.roadmap_items;
CREATE TRIGGER roadmap_item_sprint_move_guard_trg
  BEFORE UPDATE OF sprint_id ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_sprint_move();

-- Mover tarefa (com as permissões de quem chama: só quem já pode editar a tarefa).
-- _sprint_id NULL = voltar para o backlog do projeto.
CREATE OR REPLACE FUNCTION public.move_task_to_sprint(
  _item_id uuid,
  _sprint_id uuid,
  _justification text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  n integer;
BEGIN
  IF _justification IS NOT NULL AND char_length(btrim(_justification)) > 0
     AND char_length(btrim(_justification)) < 10 THEN
    RAISE EXCEPTION 'Explique a mudança com pelo menos 10 caracteres.' USING ERRCODE = '23514';
  END IF;
  PERFORM set_config('sprintflow.reason', coalesce(btrim(_justification), ''), true);

  UPDATE public.roadmap_items SET sprint_id = _sprint_id WHERE id = _item_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('sprintflow.reason', '', true);

  IF n = 0 THEN
    RAISE EXCEPTION 'Tarefa não encontrada ou sem permissão para mudar.' USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.move_task_to_sprint(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.move_task_to_sprint(uuid, uuid, text) TO authenticated;

-- ============================================================
-- 4. Encerrar sprint escreve a justificativa sozinho (resto igual à versão com minutos)
-- ============================================================

CREATE OR REPLACE FUNCTION public.complete_sprint(
  _sprint_id uuid,
  _destination text DEFAULT 'backlog',
  _target_sprint_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  s public.sprints%ROWTYPE;
  open_ids uuid[];
  snap jsonb;
  moved integer := 0;
BEGIN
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
         AND t.project_id IS NOT DISTINCT FROM s.project_id
         AND t.status <> 'completed'
    ) THEN
      RAISE EXCEPTION 'Escolha uma sprint aberta do mesmo projeto.' USING ERRCODE = '22023';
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

  IF _destination <> 'keep' AND cardinality(open_ids) > 0 THEN
    PERFORM set_config(
      'sprintflow.reason',
      'Encerramento da sprint "' || s.title || '": tarefa aberta levada para '
        || CASE WHEN _destination = 'next' THEN '"' || public.sprint_label(_target_sprint_id) || '"'
                ELSE 'o backlog do projeto' END || '.',
      true
    );
    UPDATE public.roadmap_items
       SET sprint_id = CASE WHEN _destination = 'next' THEN _target_sprint_id END,
           carry_over_count = carry_over_count + 1
     WHERE id = ANY (open_ids);
    GET DIAGNOSTICS moved = ROW_COUNT;
    PERFORM set_config('sprintflow.reason', '', true);
  END IF;

  UPDATE public.sprints
     SET status = 'completed',
         finished_at = now(),
         close_snapshot = snap || jsonb_build_object('moved', moved)
   WHERE id = _sprint_id;

  RETURN snap || jsonb_build_object('moved', moved);
END;
$$;

REVOKE ALL ON FUNCTION public.complete_sprint(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_sprint(uuid, text, uuid) TO authenticated;

-- ============================================================
-- 5. Histórico que já existia (criação e troca de coluna)
-- ============================================================

INSERT INTO public.task_events (
  roadmap_item_id, project_id, sprint_id, task_title, task_number, user_id, source,
  event_type, from_value, to_value, created_at
)
SELECT a.roadmap_item_id, r.project_id, r.sprint_id, r.title, r.task_number,
       CASE WHEN EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = a.user_id) THEN a.user_id END,
       CASE WHEN a.user_id IS NULL THEN 'sistema' ELSE 'app' END,
       CASE WHEN a.action = 'created' THEN 'created' ELSE 'status' END,
       a.from_value, a.to_value, a.created_at
  FROM public.roadmap_item_activity a
  JOIN public.roadmap_items r ON r.id = a.roadmap_item_id
 WHERE a.action IN ('created', 'status_change')
   AND NOT EXISTS (SELECT 1 FROM public.task_events e WHERE e.roadmap_item_id = a.roadmap_item_id);

COMMIT;

NOTIFY pgrst, 'reload schema';
