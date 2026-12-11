-- Desfaz 20261223000000_bugs.
-- ATENÇÃO: os bugs continuam como tarefas comuns (nada é apagado), só perdem a marca de bug.
-- team_week volta a funcionar sem o "kind" (o front ignora o campo que faltar).
BEGIN;
DROP FUNCTION IF EXISTS public.report_bug(uuid, text, text, boolean, integer, uuid, text, text);
DROP FUNCTION IF EXISTS public.list_bugs();
DROP INDEX IF EXISTS public.roadmap_items_bugs_idx;
ALTER TABLE public.roadmap_items DROP CONSTRAINT IF EXISTS roadmap_items_kind_check;
ALTER TABLE public.roadmap_items DROP COLUMN IF EXISTS kind;
-- Recria team_week sem o kind: rode de novo supabase/migrations/20261222000000_semana_do_time.sql.
NOTIFY pgrst, 'reload schema';
COMMIT;
