-- Relógio das atividades: o tempo começa em "Fazendo" e termina ao sair dele.
--   1. roadmap_items: clock_started_at (contando desde), clock_user_id (para quem conta) e
--      time_measured (os minutos gastos vieram do relógio; false = informados por alguém).
--   2. task_time_periods: cada período em Fazendo. Um por pessoa e atividade; os de atividades
--      em paralelo se sobrepõem, e o total da pessoa é a união deles.
--   3. work_seconds: só o expediente conta. Jornada de até 6h: 9h-12h e 13h-16h; acima disso:
--      8h-12h e 14h-18h. Fora os dias em que a pessoa não trabalha e os feriados do planning.
--   4. Ao ir para Testando ou Concluído sem minutos novos, o banco preenche com o relógio
--      (somado ao que já havia). Período maior que um dia de trabalho não preenche: a
--      atividade pode ter sido esquecida em Fazendo, e a pessoa confirma.
--   5. Ao voltar do Teste ou de Impedida, só conta quando a própria pessoa retoma.
-- Nada é recalculado para trás: o que já está em Fazendo começa com o relógio parado.
-- Pode rodar antes do site e mais de uma vez.
-- Rollback: supabase/rollbacks/20270109000000_relogio_rollback.sql
BEGIN;

ALTER TABLE public.roadmap_items
  ADD COLUMN IF NOT EXISTS clock_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS clock_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS time_measured boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.roadmap_items.clock_started_at IS 'Relógio contando desde; NULL = parado. Só o banco grava.';
COMMENT ON COLUMN public.roadmap_items.time_measured IS 'true = actual_minutes veio do relógio; false = informado.';

CREATE TABLE IF NOT EXISTS public.task_time_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  roadmap_item_id uuid NOT NULL REFERENCES public.roadmap_items(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  started_at timestamptz NOT NULL,
  ended_at timestamptz NOT NULL,
  -- Segundos dentro do expediente.
  work_seconds integer NOT NULL CHECK (work_seconds >= 0),
  -- Passou de um dia de trabalho: fica fora do preenchimento automático.
  needs_review boolean NOT NULL DEFAULT false,
  -- Já entrou nos minutos da atividade (ou a pessoa informou outro valor no lugar).
  counted boolean NOT NULL DEFAULT false,
  CHECK (ended_at >= started_at)
);
CREATE INDEX IF NOT EXISTS task_time_periods_item_idx ON public.task_time_periods (roadmap_item_id);
CREATE INDEX IF NOT EXISTS task_time_periods_user_idx ON public.task_time_periods (user_id, started_at);
ALTER TABLE public.task_time_periods ENABLE ROW LEVEL SECURITY;
-- Quem vê a atividade vê os períodos dela. Gravar, só o banco.
DROP POLICY IF EXISTS "Read periods of visible tasks" ON public.task_time_periods;
CREATE POLICY "Read periods of visible tasks" ON public.task_time_periods FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.roadmap_items r WHERE r.id = roadmap_item_id));
REVOKE ALL ON public.task_time_periods FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.task_time_periods TO authenticated;
GRANT ALL ON public.task_time_periods TO service_role;

CREATE OR REPLACE FUNCTION public.work_seconds(_user_id uuid, _from timestamptz, _to timestamptz)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH me AS (
    SELECT coalesce((SELECT work_minutes_per_day FROM profiles WHERE id = _user_id), 480) AS daily,
           coalesce((SELECT work_days FROM profiles WHERE id = _user_id), '{1,2,3,4,5}') AS days
  ), shift AS (
    SELECT t.a, t.b FROM me, (VALUES
      (true, time '09:00', time '12:00'), (true, time '13:00', time '16:00'),
      (false, time '08:00', time '12:00'), (false, time '14:00', time '18:00')) t(short, a, b)
    WHERE t.short = (me.daily <= 360) AND me.daily > 0
  ), day AS (
    SELECT g::date AS d FROM me, generate_series(
      (_from AT TIME ZONE 'America/Sao_Paulo')::date::timestamp,
      (_to AT TIME ZONE 'America/Sao_Paulo')::date::timestamp, interval '1 day') g
    WHERE extract(isodow FROM g)::smallint = ANY (me.days)
      AND NOT EXISTS (SELECT 1 FROM weekly_plannings p WHERE g::date = ANY (p.days_off_dates))
  )
  SELECT coalesce(sum(greatest(0, extract(epoch FROM
           least(_to, (d + b) AT TIME ZONE 'America/Sao_Paulo')
           - greatest(_from, (d + a) AT TIME ZONE 'America/Sao_Paulo')))), 0)::integer
    FROM day, shift;
$$;

-- Período maior que um dia de trabalho da pessoa.
CREATE OR REPLACE FUNCTION public.clock_too_long(_user_id uuid, _seconds integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _seconds > 60 * coalesce((SELECT work_minutes_per_day FROM profiles WHERE id = _user_id), 480);
$$;

CREATE OR REPLACE FUNCTION public.roadmap_item_clock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
  person uuid := coalesce(NEW.assignee_id, auth.uid(), NEW.user_id);
  resuming boolean := coalesce(current_setting('sprintflow.clock_action', true), '') = 'on';
  by_qa boolean := coalesce(current_setting('sprintflow.qa_action', true), '') = 'on';
  starts boolean := false;
  typed boolean;
  secs integer;
  review boolean;
  total integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.time_measured := false;
    NEW.clock_started_at := CASE WHEN NEW.status = 'in_progress' THEN now() END;
    NEW.clock_user_id := CASE WHEN NEW.status = 'in_progress' THEN person END;
    RETURN NEW;
  END IF;

  -- Retomar (resume_task_clock) é o único caminho que escreve direto nestas colunas.
  IF resuming THEN
    RETURN NEW;
  END IF;
  NEW.clock_started_at := OLD.clock_started_at;
  -- Deixa ir para NULL: é o que o ON DELETE SET NULL do perfil faz.
  IF NEW.clock_user_id IS NOT NULL THEN
    NEW.clock_user_id := OLD.clock_user_id;
  END IF;
  NEW.time_measured := OLD.time_measured;

  typed := NEW.actual_minutes IS DISTINCT FROM OLD.actual_minutes
        OR NEW.actual_hours IS DISTINCT FROM OLD.actual_hours;
  IF typed THEN
    NEW.time_measured := false;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    -- Veio do Teste, de Impedida ou de Concluído: a pessoa pode não estar ali. Só começa se
    -- foi ela mesma (ou a integração, que avisa quando o trabalho recomeça).
    starts := NEW.status = 'in_progress'
      AND (OLD.status = 'backlog' OR (NOT by_qa AND (me IS NULL OR me = person)));
  ELSIF NEW.status = 'in_progress' AND OLD.clock_started_at IS NOT NULL
        AND NEW.assignee_id IS DISTINCT FROM OLD.assignee_id
        AND person IS DISTINCT FROM OLD.clock_user_id THEN
    -- Trocou de responsável com o relógio contando: fecha o de quem saiu.
    starts := me IS NULL OR me = person;
  ELSE
    RETURN NEW;
  END IF;

  IF OLD.clock_started_at IS NOT NULL THEN
    secs := work_seconds(OLD.clock_user_id, OLD.clock_started_at, now());
    INSERT INTO task_time_periods (roadmap_item_id, user_id, started_at, ended_at, work_seconds, needs_review)
    VALUES (OLD.id, OLD.clock_user_id, OLD.clock_started_at, now(), secs, clock_too_long(OLD.clock_user_id, secs));
  END IF;
  NEW.clock_started_at := CASE WHEN starts THEN now() END;
  NEW.clock_user_id := CASE WHEN starts THEN person END;

  -- Entregou: fecha a conta.
  IF NEW.status IN ('testing', 'done') AND OLD.status NOT IN ('testing', 'done') THEN
    SELECT coalesce(sum(p.work_seconds), 0), coalesce(bool_or(p.needs_review), false)
      INTO secs, review
      FROM task_time_periods p WHERE p.roadmap_item_id = OLD.id AND NOT p.counted;
    IF secs > 0 THEN
      total := coalesce(OLD.actual_minutes, 0) + greatest(1, round(secs / 60.0))::integer;
      IF NOT typed AND NOT review THEN
        NEW.actual_minutes := total;
      END IF;
      -- Confirmou o valor do relógio (2 min de folga, porque ele segue contando com a janela
      -- aberta) e o que já havia também era dele.
      NEW.time_measured := (CASE WHEN typed THEN abs(coalesce(NEW.actual_minutes, round(NEW.actual_hours * 60)) - total) <= 2
                                 ELSE NOT review END)
                           AND (coalesce(OLD.actual_minutes, 0) = 0 OR OLD.time_measured);
      UPDATE task_time_periods SET counted = true WHERE roadmap_item_id = OLD.id AND NOT counted;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- "clo" roda antes de sync_minutes (que copia os minutos para as horas) e de validate (que exige).
DROP TRIGGER IF EXISTS roadmap_item_clock_trg ON public.roadmap_items;
CREATE TRIGGER roadmap_item_clock_trg BEFORE INSERT OR UPDATE ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.roadmap_item_clock();

-- O relógio de uma atividade, para a tela. Só responde do que a pessoa já enxerga (RLS).
--   minutes: o que preencher (o que já havia + o que o relógio contou); clock: só o relógio.
CREATE OR REPLACE FUNCTION public.task_clock(_item_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH item AS (
    SELECT r.*, CASE WHEN r.clock_started_at IS NOT NULL
                     THEN work_seconds(r.clock_user_id, r.clock_started_at, now()) ELSE 0 END AS live
      FROM roadmap_items r WHERE r.id = _item_id
  ), old AS (
    SELECT coalesce(sum(p.work_seconds), 0) AS secs, coalesce(bool_or(p.needs_review), false) AS review
      FROM task_time_periods p WHERE p.roadmap_item_id = _item_id AND NOT p.counted
  ), calc AS (
    SELECT item.*, CASE WHEN old.secs + item.live > 0 THEN greatest(1, round((old.secs + item.live) / 60.0))::integer ELSE 0 END AS clock,
           old.review OR clock_too_long(item.clock_user_id, item.live) AS review
      FROM item, old
  )
  SELECT jsonb_build_object(
    'running_since', clock_started_at,
    'clock', clock,
    'minutes', coalesce(actual_minutes, 0) + clock,
    'needs_review', review,
    'can_resume', status = 'in_progress' AND clock_started_at IS NULL
                  AND (assignee_id IS NULL OR assignee_id = auth.uid()),
    'measured', time_measured)
  FROM calc;
$$;

CREATE OR REPLACE FUNCTION public.resume_task_clock(_item_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t public.roadmap_items;
  me uuid := auth.uid();
BEGIN
  SELECT * INTO t FROM roadmap_items WHERE id = _item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Atividade não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  -- Sem usuário logado é a integração (só service_role chega aqui assim).
  IF me IS NOT NULL AND NOT (t.assignee_id = me OR (t.assignee_id IS NULL
       AND (t.user_id = me OR has_role(me, 'admin') OR is_project_member(t.project_id, me)))) THEN
    RAISE EXCEPTION 'Só o responsável pode retomar o relógio desta atividade.' USING ERRCODE = '42501';
  END IF;
  IF t.status <> 'in_progress' THEN
    RAISE EXCEPTION 'O relógio só conta em atividades em Fazendo.' USING ERRCODE = '23514';
  END IF;
  IF t.clock_started_at IS NOT NULL THEN
    RETURN;
  END IF;
  PERFORM set_config('sprintflow.clock_action', 'on', true);
  UPDATE roadmap_items SET clock_started_at = now(), clock_user_id = coalesce(t.assignee_id, me, t.user_id)
   WHERE id = _item_id;
  PERFORM set_config('sprintflow.clock_action', '', true);
END;
$$;

REVOKE ALL ON FUNCTION public.roadmap_item_clock() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.work_seconds(uuid, timestamptz, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.clock_too_long(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.task_clock(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.resume_task_clock(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.work_seconds(uuid, timestamptz, timestamptz) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.clock_too_long(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.task_clock(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resume_task_clock(uuid) TO authenticated, service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
