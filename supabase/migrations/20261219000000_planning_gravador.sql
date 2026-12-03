-- Gravador dentro do SprintFlow (Etapa A2).
--
--   1. planning_recordings.source: 'file' (vídeo ou áudio escolhido no computador) ou
--      'live' (gravado na hora pelo microfone, com ou sem o som da aba do Meet).
--   2. A transcrição começa ENQUANTO a gravação ainda está subindo: cada pedaço de 5 minutos
--      que chega já entra na fila (antes só depois de subir tudo). A gravação só fecha
--      (finish_recording_if_ready) quando passa para 'queued' e todos os pedaços ficam prontos.
--   3. O agendamento planning-transcribe roda também com pedaço de gravação em andamento.
--
-- Depende de 20261217000000_planning_reuniao_por_projeto.sql.
-- Rollback em supabase/rollbacks/20261219000000_planning_gravador_rollback.sql.

BEGIN;

ALTER TABLE public.planning_recordings
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'file';
ALTER TABLE public.planning_recordings DROP CONSTRAINT IF EXISTS planning_recordings_source_check;
ALTER TABLE public.planning_recordings ADD CONSTRAINT planning_recordings_source_check
  CHECK (source IN ('file', 'live'));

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
      WHERE r.status IN ('uploading', 'queued')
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

COMMIT;

-- Agendamento (fora da transação, como os outros)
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
       WHERE r.status IN ('uploading', 'queued')
         AND (c.status = 'uploaded'
           OR (c.status = 'processing' AND c.updated_at < now() - interval '5 minutes')
           OR (c.status = 'error' AND c.attempts < 3))
    );
  $cron$
);

NOTIFY pgrst, 'reload schema';
