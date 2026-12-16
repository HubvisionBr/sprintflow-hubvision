-- Desliga o relógio. Os minutos já gravados nas atividades ficam; os períodos são apagados.
BEGIN;
DROP TRIGGER IF EXISTS roadmap_item_clock_trg ON public.roadmap_items;
DROP FUNCTION IF EXISTS public.roadmap_item_clock();
DROP FUNCTION IF EXISTS public.task_clock(uuid);
DROP FUNCTION IF EXISTS public.resume_task_clock(uuid);
DROP FUNCTION IF EXISTS public.clock_too_long(uuid, integer);
DROP FUNCTION IF EXISTS public.work_seconds(uuid, timestamptz, timestamptz);
DROP TABLE IF EXISTS public.task_time_periods;
ALTER TABLE public.roadmap_items
  DROP COLUMN IF EXISTS clock_started_at,
  DROP COLUMN IF EXISTS clock_user_id,
  DROP COLUMN IF EXISTS time_measured;
COMMIT;

NOTIFY pgrst, 'reload schema';
