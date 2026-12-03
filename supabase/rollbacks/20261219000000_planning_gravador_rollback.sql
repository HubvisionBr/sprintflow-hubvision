-- Desfaz 20261219000000_planning_gravador.sql: a fila volta a pegar só gravação
-- 'queued' e a coluna source some (as gravações feitas pelo microfone continuam, como
-- se fossem de arquivo).

BEGIN;

CREATE OR REPLACE FUNCTION public.claim_audio_chunks(_limit integer DEFAULT 2)
RETURNS SETOF public.planning_audio_chunks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.planning_audio_chunks c
     SET status = 'processing', attempts = c.attempts + 1, updated_at = now(), error = NULL
   WHERE (c.recording_id, c.idx) IN (
     SELECT q.recording_id, q.idx
       FROM public.planning_audio_chunks q
       JOIN public.planning_recordings r ON r.id = q.recording_id
      WHERE r.status = 'queued'
        AND (q.status = 'uploaded'
          OR (q.status = 'processing' AND q.updated_at < now() - interval '5 minutes')
          OR (q.status = 'error' AND q.attempts < 3))
      ORDER BY r.created_at, q.idx
      LIMIT greatest(1, least(_limit, 5))
      FOR UPDATE OF q SKIP LOCKED
   )
  RETURNING c.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_audio_chunks(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_audio_chunks(integer) TO service_role;

ALTER TABLE public.planning_recordings DROP CONSTRAINT IF EXISTS planning_recordings_source_check;
ALTER TABLE public.planning_recordings DROP COLUMN IF EXISTS source;

COMMIT;

DO $$
BEGIN
  PERFORM cron.unschedule('planning-transcribe');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'planning-transcribe',
  '* * * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://yebysppnnwvudnjyydra.supabase.co/functions/v1/planning-transcribe',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'planning_transcribe_cron_secret')
    ),
    body := '{"mode":"cron"}'::jsonb,
    timeout_milliseconds := 150000
  )
  WHERE EXISTS (SELECT 1 FROM public.ai_settings WHERE enabled)
    AND EXISTS (
      SELECT 1 FROM public.planning_audio_chunks c
        JOIN public.planning_recordings r ON r.id = c.recording_id
       WHERE r.status = 'queued'
         AND (c.status = 'uploaded'
           OR (c.status = 'processing' AND c.updated_at < now() - interval '5 minutes')
           OR (c.status = 'error' AND c.attempts < 3))
    );
  $cron$
);

NOTIFY pgrst, 'reload schema';
