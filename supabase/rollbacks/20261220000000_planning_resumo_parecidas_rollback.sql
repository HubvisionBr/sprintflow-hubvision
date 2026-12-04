-- Desfaz 20261220000000_planning_resumo_parecidas.sql: some o resumo/decisões por projeto
-- e a lista de "É outra" das atividades (as atividades continuam).

BEGIN;

DROP TABLE IF EXISTS public.planning_meeting_notes;
DROP FUNCTION IF EXISTS public.touch_planning_meeting_notes();
ALTER TABLE public.planning_drafts DROP COLUMN IF EXISTS similar_ignored;

COMMIT;

NOTIFY pgrst, 'reload schema';
