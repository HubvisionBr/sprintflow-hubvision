-- Desfaz 20261212000000_minha_semana_trava.sql.

BEGIN;

DROP TRIGGER IF EXISTS roadmap_item_closed_week_guard_trg ON public.roadmap_items;
DROP FUNCTION IF EXISTS public.guard_closed_week();
DROP FUNCTION IF EXISTS public.admin_adjust_closed_task(uuid, text, integer, text);
DROP FUNCTION IF EXISTS public.closed_week_of_sprint(uuid);
DROP FUNCTION IF EXISTS public.my_week();

-- track_task_events volta à versão de 20261208000000_sprints_equipe.sql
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

COMMIT;

NOTIFY pgrst, 'reload schema';
