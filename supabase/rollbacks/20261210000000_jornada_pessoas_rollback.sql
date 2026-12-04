-- Desfaz 20261210000000_jornada_pessoas.sql.

BEGIN;

DROP FUNCTION IF EXISTS public.set_work_capacity(uuid, integer, smallint[]);

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_work_days_valid;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_work_minutes_per_day_range;
ALTER TABLE public.profiles
  DROP COLUMN IF EXISTS work_days,
  DROP COLUMN IF EXISTS work_minutes_per_day;

COMMIT;

NOTIFY pgrst, 'reload schema';
