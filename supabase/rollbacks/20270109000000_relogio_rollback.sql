-- Desliga o relógio. Os minutos já gravados nas atividades ficam; os períodos são apagados.
BEGIN;
SELECT cron.unschedule(jobname) FROM cron.job WHERE jobname IN ('sprintflow-pausa-fim-do-dia', 'sprintflow-pausa-meia-noite');
DROP TRIGGER IF EXISTS roadmap_item_clock_trg ON public.roadmap_items;
DROP FUNCTION IF EXISTS public.roadmap_item_clock();
DROP FUNCTION IF EXISTS public.task_clock(uuid);
DROP FUNCTION IF EXISTS public.set_task_clock(uuid, boolean);
DROP FUNCTION IF EXISTS public.pause_clocks_of_the_day();
DROP FUNCTION IF EXISTS public.close_task_clock(public.roadmap_items);
DROP FUNCTION IF EXISTS public.clock_end(timestamptz);
DROP FUNCTION IF EXISTS public.work_seconds(uuid, timestamptz, timestamptz);
DROP TABLE IF EXISTS public.task_time_periods;
ALTER TABLE public.roadmap_items
  DROP COLUMN IF EXISTS clock_started_at,
  DROP COLUMN IF EXISTS clock_user_id,
  DROP COLUMN IF EXISTS time_measured;
COMMIT;

NOTIFY pgrst, 'reload schema';
