-- ============================================================
-- Planning com datas livres (Admin edita início e fim)
--
-- Antes: um planning era sempre de segunda a sexta (week_end = week_start + 4) e os
-- feriados eram dias da semana (1 = segunda). Agora:
--
--   1. weekly_plannings: início em qualquer dia e fim >= início, até 6 semanas (42 dias).
--      Dois plannings não podem cobrir o mesmo dia (trigger com mensagem amigável).
--      Os nomes das colunas continuam week_start / week_end.
--   2. Feriados viram DATAS: days_off_dates (date[]). A coluna antiga days_off (dias da
--      semana) fica sem uso, só para o rollback ser seguro. Os valores antigos foram
--      convertidos em datas (week_start + dia - 1).
--   3. planning_week_label(início, fim): "08/12 a 19/12" com as datas reais. A versão de
--      um argumento continua existindo (compatibilidade), mas o código novo usa a de dois.
--   4. set_planning_dates(id, início, fim): o Admin muda as datas de QUALQUER planning
--      (em preparação, em andamento ou fechado). Ajusta a sprint da semana (datas e o
--      título automático), recalcula a "semana anterior" deste planning e do seguinte e,
--      se estiver em preparação, refaz a lista de pendências.
--   5. start_planning / move_planning_week: aceitam qualquer dia de início (a partir da
--      segunda desta semana). Começar sem fim = início + 4; trocar mantém a duração.
--   6. finalize_planning: título da sprint com as datas reais.
--   7. "Semana de hoje" (team_weeks, team_week, report_bug) e my_week(): pelo intervalo
--      real do planning, contando até o domingo da semana do fim (igual antes: um planning
--      de seg a sex continua valendo no fim de semana). Empate: o que começa por último.
--      my_week() calcula as horas pelas datas (dias de trabalho da pessoa no intervalo,
--      menos os feriados).
--   8. planning_capacity.available_minutes: até 6 semanas (30240 min).
--
-- Depende de 20261224000000_avisos_minhas_tarefas.sql (finalize_planning) e
-- 20261223000000_bugs.sql (team_week, report_bug).
-- Rollback em supabase/rollbacks/20261226000000_planning_datas_rollback.sql.
-- ============================================================

BEGIN;

-- 1. Datas livres ---------------------------------------------------------------
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'public.weekly_plannings'::regclass AND contype = 'c'
       AND (pg_get_constraintdef(oid) ILIKE '%isodow%' OR pg_get_constraintdef(oid) ILIKE '%week_start + 4%')
  LOOP
    EXECUTE format('ALTER TABLE public.weekly_plannings DROP CONSTRAINT %I', c.conname);
  END LOOP;

  FOR c IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'public.planning_capacity'::regclass AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%available_minutes%'
  LOOP
    EXECUTE format('ALTER TABLE public.planning_capacity DROP CONSTRAINT %I', c.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.weekly_plannings DROP CONSTRAINT IF EXISTS weekly_plannings_dates_check;
ALTER TABLE public.weekly_plannings ADD CONSTRAINT weekly_plannings_dates_check
  CHECK (week_end >= week_start AND week_end - week_start <= 41);

ALTER TABLE public.planning_capacity DROP CONSTRAINT IF EXISTS planning_capacity_available_minutes_check;
ALTER TABLE public.planning_capacity ADD CONSTRAINT planning_capacity_available_minutes_check
  CHECK (available_minutes BETWEEN 0 AND 30240);

-- 2. Feriados como datas ----------------------------------------------------------
ALTER TABLE public.weekly_plannings
  ADD COLUMN IF NOT EXISTS days_off_dates date[] NOT NULL DEFAULT '{}';

UPDATE public.weekly_plannings p
   SET days_off_dates = coalesce((
         SELECT array_agg(DISTINCT (p.week_start + (d - 1)) ORDER BY (p.week_start + (d - 1)))
           FROM unnest(p.days_off) d
          WHERE d BETWEEN 1 AND 7
       ), '{}')
 WHERE cardinality(p.days_off_dates) = 0 AND cardinality(p.days_off) > 0;

COMMENT ON COLUMN public.weekly_plannings.days_off_dates IS
  'Feriados / dias sem trabalho do planning (datas dentro do intervalo). Saem da carga de todos.';
COMMENT ON COLUMN public.weekly_plannings.days_off IS
  'SEM USO desde 20261226000000_planning_datas (trocada por days_off_dates). Mantida só para o rollback.';
COMMENT ON COLUMN public.weekly_plannings.week_start IS 'Primeiro dia do planning (qualquer dia da semana).';
COMMENT ON COLUMN public.weekly_plannings.week_end IS 'Último dia do planning (até 41 dias depois do início).';

GRANT UPDATE (days_off, days_off_dates, notes, agenda) ON public.weekly_plannings TO authenticated;

-- 3. Rótulos e "semana de hoje" -------------------------------------------------
-- "08/12 a 19/12"
CREATE OR REPLACE FUNCTION public.planning_week_label(_start date, _end date)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT to_char(_start, 'DD/MM') || ' a ' || to_char(_end, 'DD/MM');
$$;

GRANT EXECUTE ON FUNCTION public.planning_week_label(date, date) TO authenticated, service_role;

-- O dia faz parte do planning? Vale do início até o domingo da semana do fim.
CREATE OR REPLACE FUNCTION public.planning_covers_day(_start date, _end date, _day date)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT _day BETWEEN _start AND _end + (7 - extract(isodow FROM _end)::integer);
$$;

GRANT EXECUTE ON FUNCTION public.planning_covers_day(date, date, date) TO authenticated, service_role;

-- 4. Trava: datas válidas, sem cobrir dias de outro planning; feriados só dentro do intervalo
CREATE OR REPLACE FUNCTION public.guard_planning_dates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  other public.weekly_plannings%ROWTYPE;
BEGIN
  IF NEW.week_start IS NULL OR NEW.week_end IS NULL THEN
    RAISE EXCEPTION 'Informe o início e o fim do planning.' USING ERRCODE = '23514';
  END IF;
  IF NEW.week_end < NEW.week_start THEN
    RAISE EXCEPTION 'O fim do planning não pode ser antes do início.' USING ERRCODE = '23514';
  END IF;
  IF NEW.week_end - NEW.week_start > 41 THEN
    RAISE EXCEPTION 'Um planning dura no máximo 6 semanas.' USING ERRCODE = '23514';
  END IF;

  NEW.days_off_dates := coalesce((
    SELECT array_agg(DISTINCT d ORDER BY d)
      FROM unnest(coalesce(NEW.days_off_dates, '{}'::date[])) d
     WHERE d BETWEEN NEW.week_start AND NEW.week_end
  ), '{}'::date[]);

  IF TG_OP = 'UPDATE' AND NEW.week_start = OLD.week_start AND NEW.week_end = OLD.week_end THEN
    RETURN NEW;
  END IF;

  -- Uma troca de datas por vez (evita dois Admins criarem plannings que se cruzam).
  PERFORM pg_advisory_xact_lock(hashtext('sprintflow.weekly_plannings.dates'));
  SELECT * INTO other FROM public.weekly_plannings
   WHERE id <> NEW.id AND week_start <= NEW.week_end AND week_end >= NEW.week_start
   ORDER BY week_start LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Essas datas cruzam com o planning de % (%). Um dia só pode estar em um planning.',
      public.planning_week_label(other.week_start, other.week_end),
      CASE other.status WHEN 'preparing' THEN 'em preparação' WHEN 'active' THEN 'em andamento' ELSE 'fechado' END
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS weekly_plannings_dates_trg ON public.weekly_plannings;
CREATE TRIGGER weekly_plannings_dates_trg
  BEFORE INSERT OR UPDATE ON public.weekly_plannings
  FOR EACH ROW EXECUTE FUNCTION public.guard_planning_dates();

-- 5. Semana anterior pelas datas (uso interno) -------------------------------------
-- Em preparação: o planning em andamento mais recente que termina antes do início (é ele
-- que o Finalizar fecha). Em andamento / fechado: o mais recente em andamento ou fechado.
-- Planning em preparação também refaz a lista de pendências.
CREATE OR REPLACE FUNCTION public.refresh_planning_previous(_planning_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.weekly_plannings%ROWTYPE;
  prev uuid;
BEGIN
  SELECT * INTO p FROM public.weekly_plannings WHERE id = _planning_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT id INTO prev FROM public.weekly_plannings
   WHERE id <> p.id AND week_end < p.week_start
     AND (status = 'active' OR (p.status <> 'preparing' AND status = 'closed'))
   ORDER BY week_start DESC LIMIT 1;
  IF prev IS DISTINCT FROM p.previous_planning_id THEN
    UPDATE public.weekly_plannings SET previous_planning_id = prev WHERE id = p.id;
  END IF;
  IF p.status = 'preparing' THEN
    PERFORM public.sync_planning_carryover(p.id);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_planning_previous(uuid) FROM PUBLIC, anon, authenticated;

-- 6. Editar as datas de qualquer planning (Admin) ----------------------------------
CREATE OR REPLACE FUNCTION public.set_planning_dates(_planning_id uuid, _start date, _end date)
RETURNS public.weekly_plannings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.weekly_plannings%ROWTYPE;
  old_label text;
  new_label text;
  old_next uuid;
  new_next uuid;
BEGIN
  PERFORM public.assert_admin();
  SELECT * INTO p FROM public.weekly_plannings WHERE id = _planning_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Planning não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF _start IS NULL OR _end IS NULL THEN
    RAISE EXCEPTION 'Informe o início e o fim do planning.' USING ERRCODE = '23514';
  END IF;
  IF _end < _start THEN
    RAISE EXCEPTION 'O fim do planning não pode ser antes do início.' USING ERRCODE = '23514';
  END IF;
  IF _end - _start > 41 THEN
    RAISE EXCEPTION 'Um planning dura no máximo 6 semanas.' USING ERRCODE = '23514';
  END IF;
  IF _start = p.week_start AND _end = p.week_end THEN
    RETURN p;
  END IF;

  old_label := public.planning_week_label(p.week_start, p.week_end);
  new_label := public.planning_week_label(_start, _end);

  SELECT id INTO old_next FROM public.weekly_plannings
   WHERE id <> p.id AND week_start > p.week_end ORDER BY week_start LIMIT 1;

  -- O trigger confere se cruza com outro planning e tira os feriados de fora do intervalo.
  UPDATE public.weekly_plannings SET week_start = _start, week_end = _end WHERE id = p.id;

  -- Sprint da semana acompanha (o título só muda se ainda for o automático).
  IF p.sprint_id IS NOT NULL THEN
    UPDATE public.sprints
       SET start_date = _start,
           end_date = _end,
           title = CASE WHEN title IN ('Semana ' || old_label, 'Semana ' || public.planning_week_label(p.week_start))
                        THEN 'Semana ' || new_label ELSE title END
     WHERE id = p.sprint_id;
  END IF;

  SELECT id INTO new_next FROM public.weekly_plannings
   WHERE id <> p.id AND week_start > _end ORDER BY week_start LIMIT 1;

  PERFORM public.refresh_planning_previous(p.id);
  IF old_next IS NOT NULL THEN
    PERFORM public.refresh_planning_previous(old_next);
  END IF;
  IF new_next IS NOT NULL AND new_next IS DISTINCT FROM old_next THEN
    PERFORM public.refresh_planning_previous(new_next);
  END IF;

  SELECT * INTO p FROM public.weekly_plannings WHERE id = _planning_id;
  RETURN p;
END;
$$;

REVOKE ALL ON FUNCTION public.set_planning_dates(uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_planning_dates(uuid, date, date) TO authenticated;

-- 7. Começar e trocar a semana com datas livres -------------------------------------
-- Assinatura nova (fim e feriados por data); _days_off (dias da semana) continua aceito
-- para quem ainda chama do jeito antigo.
DROP FUNCTION IF EXISTS public.start_planning(date, smallint[]);

CREATE OR REPLACE FUNCTION public.start_planning(
  _week_start date,
  _days_off smallint[] DEFAULT '{}',
  _week_end date DEFAULT NULL,
  _days_off_dates date[] DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_id uuid;
  prev uuid;
  this_monday date := date_trunc('week', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;
  fin date := coalesce(_week_end, _week_start + 4);
  off date[];
BEGIN
  PERFORM public.assert_admin();
  IF _week_start IS NULL THEN
    RAISE EXCEPTION 'Informe o início do planning.' USING ERRCODE = '23514';
  END IF;
  IF _week_start < this_monday THEN
    RAISE EXCEPTION 'Não dá para começar um planning numa semana que já passou.' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.weekly_plannings WHERE status = 'preparing') THEN
    RAISE EXCEPTION 'Já existe um planning em preparação. Finalize ou exclua antes de começar outro.' USING ERRCODE = '23514';
  END IF;

  IF _days_off_dates IS NOT NULL THEN
    off := _days_off_dates;
  ELSE
    SELECT coalesce(array_agg(_week_start + i ORDER BY i), '{}') INTO off
      FROM generate_series(0, fin - _week_start) i
     WHERE extract(isodow FROM _week_start + i)::smallint = ANY (coalesce(_days_off, '{}'::smallint[]));
  END IF;

  -- Semana anterior = o planning em andamento mais recente, que termina antes deste.
  SELECT id INTO prev FROM public.weekly_plannings
   WHERE status = 'active' AND week_end < _week_start
   ORDER BY week_start DESC LIMIT 1;

  -- O trigger confere as datas (fim, duração e se cruza com outro planning).
  INSERT INTO public.weekly_plannings (week_start, week_end, days_off_dates, previous_planning_id, created_by)
  VALUES (_week_start, fin, off, prev, auth.uid())
  RETURNING id INTO new_id;

  PERFORM public.sync_planning_carryover(new_id);
  RETURN new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.start_planning(date, smallint[], date, date[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_planning(date, smallint[], date, date[]) TO authenticated;

-- Trocar o início de um planning em preparação: mantém a duração e leva os feriados junto.
CREATE OR REPLACE FUNCTION public.move_planning_week(_planning_id uuid, _week_start date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.weekly_plannings%ROWTYPE;
  prev uuid;
  shift integer;
  this_monday date := date_trunc('week', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;
BEGIN
  PERFORM public.assert_admin();
  SELECT * INTO p FROM public.weekly_plannings WHERE id = _planning_id FOR UPDATE;
  IF NOT FOUND OR p.status <> 'preparing' THEN
    RAISE EXCEPTION 'Só dá para trocar a semana de um planning em preparação.' USING ERRCODE = '23514';
  END IF;
  IF _week_start IS NULL THEN
    RAISE EXCEPTION 'Informe o novo início do planning.' USING ERRCODE = '23514';
  END IF;
  IF _week_start < this_monday THEN
    RAISE EXCEPTION 'Não dá para planejar uma semana que já passou.' USING ERRCODE = '23514';
  END IF;
  IF _week_start = p.week_start THEN
    RETURN;
  END IF;
  shift := _week_start - p.week_start;

  SELECT id INTO prev FROM public.weekly_plannings
   WHERE status = 'active' AND week_end < _week_start AND id <> _planning_id
   ORDER BY week_start DESC LIMIT 1;

  UPDATE public.weekly_plannings
     SET week_start = _week_start,
         week_end = p.week_end + shift,
         days_off_dates = coalesce((SELECT array_agg(d + shift ORDER BY d) FROM unnest(p.days_off_dates) d), '{}'),
         previous_planning_id = prev
   WHERE id = _planning_id;

  -- Pendências da semana anterior acompanham a nova semana.
  PERFORM public.sync_planning_carryover(_planning_id);
END;
$$;

REVOKE ALL ON FUNCTION public.move_planning_week(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.move_planning_week(uuid, date) TO authenticated;

-- 8. Minha semana: horas pelas datas reais -------------------------------------------
CREATE OR REPLACE FUNCTION public.my_week()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.weekly_plannings%ROWTYPE;
  per_day integer;
  wdays smallint[];
  adj integer;
  days integer;
  today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;
  -- O planning em andamento de hoje; sem ele, o em andamento mais recente.
  SELECT * INTO p FROM public.weekly_plannings
   WHERE status = 'active'
   ORDER BY public.planning_covers_day(week_start, week_end, today) DESC, week_start DESC
   LIMIT 1;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT available_minutes INTO adj FROM public.planning_capacity
   WHERE planning_id = p.id AND user_id = auth.uid();
  IF adj IS NULL THEN
    SELECT pr.work_minutes_per_day, pr.work_days INTO per_day, wdays
      FROM public.profiles pr WHERE pr.id = auth.uid();
    SELECT count(*) INTO days
      FROM generate_series(0, p.week_end - p.week_start) i
     WHERE extract(isodow FROM p.week_start + i)::smallint = ANY (coalesce(wdays, '{1,2,3,4,5}'::smallint[]))
       AND NOT ((p.week_start + i) = ANY (p.days_off_dates));
    adj := coalesce(per_day, 480) * days;
  END IF;

  RETURN jsonb_build_object(
    'id', p.id,
    'week_start', p.week_start,
    'week_end', p.week_end,
    'days_off', to_jsonb(p.days_off),
    'days_off_dates', to_jsonb(p.days_off_dates),
    'notes', p.notes,
    'sprint_id', p.sprint_id,
    'finalized_at', p.finalized_at,
    'available_minutes', adj);
END;
$$;

REVOKE ALL ON FUNCTION public.my_week() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_week() TO authenticated;

-- Semana fechada com as datas reais ("30/11 a 11/12").
CREATE OR REPLACE FUNCTION public.closed_week_of_sprint(_sprint_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.planning_week_label(week_start, week_end)
    FROM public.weekly_plannings
   WHERE _sprint_id IS NOT NULL AND sprint_id = _sprint_id AND status = 'closed'
   ORDER BY week_start DESC
   LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.closed_week_of_sprint(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.closed_week_of_sprint(uuid) TO authenticated, service_role;

-- 9. Semana do time pelo intervalo real ---------------------------------------------
CREATE OR REPLACE FUNCTION public.team_weeks()
RETURNS TABLE (id uuid, week_start date, week_end date, status text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.week_start, p.week_end, p.status
    FROM public.weekly_plannings p
   WHERE auth.uid() IS NOT NULL
     AND (
       (p.status IN ('active', 'closed') AND p.sprint_id IS NOT NULL)
       OR (p.status = 'preparing' AND public.planning_covers_day(p.week_start, p.week_end, public.team_today()))
     )
   ORDER BY p.week_start DESC
   LIMIT 26;
$$;

REVOKE ALL ON FUNCTION public.team_weeks() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.team_weeks() TO authenticated;

-- (cópia de team_week de 20261223000000_bugs.sql; só a "semana de hoje" mudou)
CREATE OR REPLACE FUNCTION public.team_week(_planning_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pl public.weekly_plannings%ROWTYPE;
  me uuid := auth.uid();
  admin boolean;
  today date := public.team_today();
  items jsonb;
BEGIN
  IF me IS NULL THEN
    RETURN NULL;
  END IF;

  IF _planning_id IS NULL THEN
    SELECT * INTO pl FROM public.weekly_plannings
     WHERE public.planning_covers_day(week_start, week_end, today)
     ORDER BY week_start DESC LIMIT 1;
    IF NOT FOUND THEN
      SELECT * INTO pl FROM public.weekly_plannings
       WHERE status = 'active' AND sprint_id IS NOT NULL
       ORDER BY week_start DESC LIMIT 1;
    END IF;
  ELSE
    SELECT * INTO pl FROM public.weekly_plannings WHERE id = _planning_id;
  END IF;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF pl.status = 'preparing' AND NOT public.planning_covers_day(pl.week_start, pl.week_end, today) THEN
    RETURN NULL;
  END IF;

  admin := public.has_role(me, 'admin');

  WITH src AS (
    SELECT t.id, t.task_number, t.title, t.status, t.priority, t.project_id,
           coalesce(t.assignee_id, t.user_id) AS assignee_id,
           t.estimated_minutes, t.actual_minutes, t.completed_at, t.created_at, true AS is_task, t.kind
      FROM public.roadmap_items t
     WHERE pl.status <> 'preparing' AND pl.sprint_id IS NOT NULL AND t.sprint_id = pl.sprint_id
    UNION ALL
    SELECT coalesce(t.id, d.id), t.task_number, coalesce(t.title, d.title),
           coalesce(t.status, 'backlog'), coalesce(d.priority, t.priority),
           coalesce(d.project_id, t.project_id),
           coalesce(d.assignee_id, t.assignee_id, t.user_id),
           coalesce(d.estimated_minutes, t.estimated_minutes), t.actual_minutes, t.completed_at,
           d.created_at, t.id IS NOT NULL, coalesce(t.kind, 'task')
      FROM public.planning_drafts d
      LEFT JOIN public.roadmap_items t ON t.id = d.task_id
     WHERE pl.status = 'preparing' AND d.planning_id = pl.id AND d.decision = 'include'
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id,
           'task_number', s.task_number,
           'task_prefix', pr.task_prefix,
           'title', s.title,
           'status', s.status,
           'priority', s.priority,
           'kind', s.kind,
           'project_id', s.project_id,
           'project_name', pr.name,
           'assignee_id', s.assignee_id,
           'assignee_email', pe.email,
           'assignee_display_name', pe.display_name,
           'assignee_avatar_url', pe.avatar_url,
           'estimated_minutes', s.estimated_minutes,
           'actual_minutes', s.actual_minutes,
           'completed_at', s.completed_at,
           'can_open', s.is_task AND (admin
                       OR (s.project_id IS NOT NULL AND (public.is_project_member(s.project_id, me) OR pr.user_id = me)))
         ) ORDER BY pr.name NULLS LAST, s.task_number NULLS LAST, s.created_at), '[]'::jsonb)
    INTO items
    FROM src s
    LEFT JOIN public.projects pr ON pr.id = s.project_id
    LEFT JOIN public.profiles pe ON pe.id = s.assignee_id;

  RETURN jsonb_build_object(
    'id', pl.id,
    'week_start', pl.week_start,
    'week_end', pl.week_end,
    'status', pl.status,
    'notes', pl.notes,
    'tasks', items
  );
END;
$$;

REVOKE ALL ON FUNCTION public.team_week(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.team_week(uuid) TO authenticated;

-- (cópia de report_bug de 20261223000000_bugs.sql; só a "semana de hoje" mudou)
CREATE OR REPLACE FUNCTION public.report_bug(
  _project_id uuid,
  _title text,
  _description text,
  _fixed boolean,
  _actual_minutes integer DEFAULT NULL,
  _assignee_id uuid DEFAULT NULL,
  _priority text DEFAULT 'medium',
  _task_type text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
  proj public.projects%ROWTYPE;
  today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  who uuid;
  target uuid;
  where_label text;
  new_id uuid;
  new_number integer;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Entre na plataforma para continuar.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO proj FROM public.projects WHERE id = _project_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Projeto não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF proj.project_type = 'log' THEN
    RAISE EXCEPTION 'Projetos de apontamento não recebem bugs. Escolha o projeto onde o erro aconteceu.' USING ERRCODE = '23514';
  END IF;
  IF NOT public.can_use_project(_project_id, me) THEN
    RAISE EXCEPTION 'Você só pode registrar bugs nos projetos de que participa.' USING ERRCODE = '42501';
  END IF;
  IF char_length(btrim(coalesce(_title, ''))) < 3 OR char_length(btrim(_title)) > 200 THEN
    RAISE EXCEPTION 'Descreva o bug em 3 a 200 letras.' USING ERRCODE = '23514';
  END IF;
  IF coalesce(_priority, '') NOT IN ('low', 'medium', 'high', 'critical') THEN
    RAISE EXCEPTION 'Gravidade inválida.' USING ERRCODE = '22023';
  END IF;
  IF _task_type IS NOT NULL AND _task_type NOT IN ('BE', 'FE', 'DB', 'N8N') THEN
    RAISE EXCEPTION 'Área inválida.' USING ERRCODE = '22023';
  END IF;
  IF _fixed AND coalesce(_actual_minutes, 0) <= 0 THEN
    RAISE EXCEPTION 'Informe quanto tempo levou a correção.' USING ERRCODE = '23514';
  END IF;

  -- Quem corrigiu / vai corrigir: conta ativa. "Já corrigi" sem nome = quem registrou.
  IF _assignee_id IS NOT NULL THEN
    SELECT id INTO who FROM public.profiles WHERE id = _assignee_id AND is_active;
    IF who IS NULL THEN
      RAISE EXCEPTION 'Essa pessoa não está ativa na plataforma.' USING ERRCODE = '23514';
    END IF;
  ELSIF _fixed THEN
    who := me;
  END IF;
  IF who IS NOT NULL AND NOT public.is_project_member(_project_id, who) AND proj.user_id IS DISTINCT FROM who THEN
    INSERT INTO public.project_members (project_id, user_id) VALUES (_project_id, who)
    ON CONFLICT DO NOTHING;
  END IF;

  -- Onde o bug entra: sprint da semana > sprint em andamento do projeto > backlog.
  SELECT s.id, s.title INTO target, where_label
    FROM public.weekly_plannings p
    JOIN public.sprints s ON s.id = p.sprint_id
    JOIN public.sprint_projects sp ON sp.sprint_id = s.id AND sp.project_id = _project_id
   WHERE p.status = 'active'
     AND public.planning_covers_day(p.week_start, p.week_end, today)
     AND s.status <> 'completed' AND s.finished_at IS NULL
   ORDER BY p.week_start DESC
   LIMIT 1;
  IF target IS NULL THEN
    SELECT s.id, s.title INTO target, where_label
      FROM public.sprints s
      JOIN public.sprint_projects sp ON sp.sprint_id = s.id AND sp.project_id = _project_id
     WHERE s.status <> 'completed' AND s.finished_at IS NULL
       AND s.start_date <= today AND (s.end_date IS NULL OR s.end_date >= today)
     ORDER BY s.start_date DESC
     LIMIT 1;
  END IF;

  PERFORM set_config('sprintflow.reason', 'Bug registrado pelo botão Registrar bug.', true);
  INSERT INTO public.roadmap_items
    (title, description, project_id, sprint_id, assignee_id, priority, task_type, kind,
     status, actual_minutes, user_id)
  VALUES
    (btrim(_title), nullif(btrim(coalesce(_description, '')), ''), _project_id, target, who,
     _priority, _task_type, 'bug',
     CASE WHEN _fixed THEN 'done' ELSE 'backlog' END,
     CASE WHEN _fixed THEN _actual_minutes END, me)
  RETURNING id, task_number INTO new_id, new_number;
  PERFORM set_config('sprintflow.reason', '', true);

  RETURN jsonb_build_object(
    'id', new_id,
    'key', CASE WHEN proj.task_prefix IS NOT NULL AND new_number IS NOT NULL THEN proj.task_prefix || '-' || new_number END,
    'sprint', where_label
  );
END;
$$;

REVOKE ALL ON FUNCTION public.report_bug(uuid, text, text, boolean, integer, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_bug(uuid, text, text, boolean, integer, uuid, text, text) TO authenticated;

-- 10. Finalizar: título da sprint com as datas reais -----------------------------------
-- (cópia de finalize_planning de 20261224000000_avisos_minhas_tarefas.sql; só o rótulo mudou)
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
  label := public.planning_week_label(p.week_start, p.week_end);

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

NOTIFY pgrst, 'reload schema';

COMMIT;
