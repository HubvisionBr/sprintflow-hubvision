-- Desfaz 20261211000000_planning_semanal.sql.
-- As sprints da semana e as tarefas criadas pelo planning CONTINUAM (viram sprints comuns).
-- Avisos planning_week já enviados são apagados (o tipo deixa de existir).

BEGIN;

DROP FUNCTION IF EXISTS public.finalize_planning(uuid);
DROP FUNCTION IF EXISTS public.start_planning(date, smallint[]);
DROP FUNCTION IF EXISTS public.sync_planning_carryover(uuid);
DROP FUNCTION IF EXISTS public.assert_admin();

DROP TABLE IF EXISTS public.planning_capacity;
DROP TABLE IF EXISTS public.planning_drafts;
DROP TABLE IF EXISTS public.weekly_plannings;
DROP FUNCTION IF EXISTS public.guard_planning_open();
DROP FUNCTION IF EXISTS public.touch_planning_draft();
DROP FUNCTION IF EXISTS public.planning_week_label(date);
DROP FUNCTION IF EXISTS public.format_minutes_pt(integer);

DELETE FROM public.notifications WHERE type = 'planning_week';
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('impediment_person', 'demand_assigned', 'linked_task', 'impediment_resolved'));

-- track_roadmap_item volta à versão de 20261202000000_impedimentos.sql
CREATE OR REPLACE FUNCTION public.track_roadmap_item()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  sprint_start date;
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

  -- Escopo: entrou na sprint depois do dia de início? (sobra de outra sprint não conta)
  IF NEW.sprint_id IS NULL THEN
    NEW.added_after_sprint_start := false;
  ELSIF TG_OP = 'INSERT' OR NEW.sprint_id IS DISTINCT FROM OLD.sprint_id THEN
    IF TG_OP = 'UPDATE' AND NEW.carry_over_count > OLD.carry_over_count THEN
      NEW.added_after_sprint_start := false;
    ELSE
      SELECT s.start_date INTO sprint_start FROM public.sprints s WHERE s.id = NEW.sprint_id;
      NEW.added_after_sprint_start := coalesce(today > sprint_start, false);
    END IF;
  ELSE
    NEW.added_after_sprint_start := OLD.added_after_sprint_start;
  END IF;

  RETURN NEW;
END;
$$;

COMMIT;

NOTIFY pgrst, 'reload schema';
