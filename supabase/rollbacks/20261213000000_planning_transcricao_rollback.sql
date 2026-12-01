-- Desfaz 20261213000000_planning_transcricao.sql (apaga as transcrições salvas).

BEGIN;

DROP TABLE IF EXISTS public.planning_transcripts;
DROP FUNCTION IF EXISTS public.touch_planning_transcript();

COMMIT;

NOTIFY pgrst, 'reload schema';
