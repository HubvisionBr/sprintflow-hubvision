-- Desfaz 20261222000000_semana_do_time (só remove as funções; nenhum dado é apagado).
BEGIN;
DROP FUNCTION IF EXISTS public.team_week(uuid);
DROP FUNCTION IF EXISTS public.team_weeks();
DROP FUNCTION IF EXISTS public.team_today();
NOTIFY pgrst, 'reload schema';
COMMIT;
