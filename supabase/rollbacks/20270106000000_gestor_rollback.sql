-- Desfaz 20270106000000_gestor.sql. As datas já ajustadas e os papéis de Admin não voltam sozinhos.
BEGIN;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['projects', 'project_members', 'sprints', 'roadmap_items', 'task_comments', 'task_attachments']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Manager is read only: insert" ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS "Manager is read only: update" ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS "Manager is read only: delete" ON public.%I', t);
  END LOOP;
END $$;
DROP FUNCTION IF EXISTS public.is_read_only_manager();

DROP FUNCTION IF EXISTS public.manager_task(uuid);
DROP FUNCTION IF EXISTS public.manager_sprint(uuid);
DROP FUNCTION IF EXISTS public.manager_sprints();
DROP FUNCTION IF EXISTS public.manager_scope(uuid);
DROP FUNCTION IF EXISTS public.assert_manager();
DROP FUNCTION IF EXISTS public.my_manager_access();
DROP TABLE IF EXISTS public.manager_access;
DROP TRIGGER IF EXISTS weekly_plannings_number_trg ON public.weekly_plannings;
DROP FUNCTION IF EXISTS public.number_planning_sprint();
DROP INDEX IF EXISTS public.weekly_plannings_sprint_number_idx;
ALTER TABLE public.weekly_plannings DROP COLUMN IF EXISTS sprint_number;

DROP FUNCTION IF EXISTS public.set_planning_dates(uuid, date, date, boolean);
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

COMMIT;

NOTIFY pgrst, 'reload schema';
