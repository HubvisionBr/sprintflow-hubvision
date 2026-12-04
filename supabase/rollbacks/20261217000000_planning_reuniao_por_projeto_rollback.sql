-- Desfaz 20261217000000_planning_reuniao_por_projeto.sql.
-- As partes da transcrição de cada planning são juntadas de volta numa transcrição só
-- (com o nome do projeto antes de cada parte). Gravações e pedidos da IA perdem o projeto.

DO $$
BEGIN
  PERFORM cron.unschedule('planning-ai');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

BEGIN;

-- Transcrição volta a ser uma por planning
CREATE TEMP TABLE _merged_transcripts ON COMMIT DROP AS
SELECT t.planning_id,
       (array_agg(t.source ORDER BY t.created_at DESC))[1] AS source,
       CASE WHEN count(*) = 1 THEN min(t.file_name) END AS file_name,
       left(
         CASE WHEN count(*) = 1 THEN min(t.content)
              ELSE string_agg('== ' || coalesce(pr.name, 'Assuntos gerais') || ' ==' || E'\n' || t.content, E'\n\n'
                              ORDER BY t.project_id NULLS LAST, t.created_at)
         END,
         2000000) AS content
  FROM public.planning_transcripts t
  LEFT JOIN public.projects pr ON pr.id = t.project_id
 GROUP BY t.planning_id;

DELETE FROM public.planning_transcripts;

DROP INDEX IF EXISTS public.planning_transcripts_group_idx;
DROP INDEX IF EXISTS public.planning_transcripts_recording_idx;
ALTER TABLE public.planning_transcripts DROP CONSTRAINT IF EXISTS planning_transcripts_pkey;
ALTER TABLE public.planning_transcripts
  DROP COLUMN IF EXISTS id,
  DROP COLUMN IF EXISTS project_id,
  DROP COLUMN IF EXISTS recording_id,
  DROP COLUMN IF EXISTS created_at;
ALTER TABLE public.planning_transcripts ADD PRIMARY KEY (planning_id);

INSERT INTO public.planning_transcripts (planning_id, source, file_name, content)
SELECT planning_id, source, file_name, content FROM _merged_transcripts;

COMMENT ON TABLE public.planning_transcripts IS
  'Transcrição da reunião de cada planning (texto). Só Admin. O áudio nunca fica guardado aqui.';

-- Gravação volta a substituir a transcrição do planning
CREATE OR REPLACE FUNCTION public.finish_recording_if_ready(_recording_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.planning_recordings%ROWTYPE;
  pending integer;
  failed integer;
  full_text text;
BEGIN
  SELECT * INTO r FROM public.planning_recordings WHERE id = _recording_id FOR UPDATE;
  IF NOT FOUND OR r.status <> 'queued' THEN
    RETURN coalesce(r.status, 'missing');
  END IF;

  SELECT count(*) FILTER (WHERE status IN ('uploaded', 'processing') OR (status = 'error' AND attempts < 3)),
         count(*) FILTER (WHERE status = 'error' AND attempts >= 3)
    INTO pending, failed
    FROM public.planning_audio_chunks WHERE recording_id = _recording_id;

  IF pending > 0 THEN
    RETURN 'queued';
  END IF;
  IF failed > 0 THEN
    UPDATE public.planning_recordings
       SET status = 'error', finished_at = now(),
           error = failed || ' pedaço(s) não foram transcritos depois de 3 tentativas.'
     WHERE id = _recording_id;
    RETURN 'error';
  END IF;

  SELECT string_agg(coalesce(nullif(btrim(text), ''), '[sem fala]'), E'\n' ORDER BY idx)
    INTO full_text
    FROM public.planning_audio_chunks WHERE recording_id = _recording_id;

  INSERT INTO public.planning_transcripts (planning_id, source, file_name, content)
  VALUES (r.planning_id, 'audio', r.file_name, coalesce(nullif(full_text, ''), '[sem fala]'))
  ON CONFLICT (planning_id) DO UPDATE
    SET source = 'audio', file_name = excluded.file_name, content = excluded.content;

  UPDATE public.planning_recordings SET status = 'done', finished_at = now(), error = NULL WHERE id = _recording_id;
  RETURN 'done';
END;
$$;

REVOKE ALL ON FUNCTION public.finish_recording_if_ready(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_recording_if_ready(uuid) TO service_role;

DROP FUNCTION IF EXISTS public.planning_ai_due();
DROP INDEX IF EXISTS public.planning_ai_jobs_group_idx;
ALTER TABLE public.planning_ai_jobs DROP COLUMN IF EXISTS project_id;
ALTER TABLE public.planning_recordings DROP COLUMN IF EXISTS project_id;
ALTER TABLE public.weekly_plannings DROP COLUMN IF EXISTS agenda;

COMMIT;

-- Agendamento como era em 20261216000000
SELECT cron.schedule(
  'planning-ai',
  '* * * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://yebysppnnwvudnjyydra.supabase.co/functions/v1/planning-ai',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'planning_ai_cron_secret')
    ),
    body := '{"mode":"cron"}'::jsonb,
    timeout_milliseconds := 150000
  )
  WHERE EXISTS (SELECT 1 FROM public.ai_settings WHERE enabled)
    AND EXISTS (
      SELECT 1 FROM public.planning_ai_jobs
       WHERE status = 'queued'
          OR (status = 'merging' AND updated_at < now() - interval '1 minute')
    );
  $cron$
);

NOTIFY pgrst, 'reload schema';
