-- Planning: reunião por projeto (Etapa A1).
--
-- A reunião do planning passa a ser dividida por projeto: cada projeto da pauta tem a sua
-- transcrição (que pode ter várias partes: texto colado, arquivo ou gravação), e a IA lê
-- e sugere as atividades de cada projeto separado.
--
--   1. weekly_plannings.agenda: a ordem dos projetos na pauta da reunião.
--   2. planning_transcripts: deixa de ser "uma por planning". Cada linha é uma PARTE, de um
--      projeto (project_id) ou dos "Assuntos gerais" (project_id NULL). Uma parte nova não
--      apaga as outras. A transcrição antiga (de antes desta migration) vira Assuntos gerais.
--   3. planning_recordings.project_id: de que projeto é a gravação. Ao terminar de
--      transcrever, ela vira uma parte nova da transcrição daquele projeto.
--   4. planning_ai_jobs.project_id: a IA lê um projeto por vez. planning_ai_due() diz quais
--      projetos têm transcrição nova ainda não lida; a edge function planning-ai começa
--      sozinha a leitura deles (pg_cron), sem o Admin precisar clicar.
--
-- Depende de 20261216000000_planning_ia_atividades.sql.
-- Rollback em supabase/rollbacks/20261217000000_planning_reuniao_por_projeto_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Pauta da reunião
-- ============================================================

ALTER TABLE public.weekly_plannings
  ADD COLUMN IF NOT EXISTS agenda uuid[] NOT NULL DEFAULT '{}';

COMMENT ON COLUMN public.weekly_plannings.agenda IS
  'Projetos da pauta da reunião do planning, na ordem em que serão conversados.';

GRANT UPDATE (days_off, notes, agenda) ON public.weekly_plannings TO authenticated;

-- ============================================================
-- 2. Transcrição em partes, por projeto
-- ============================================================

ALTER TABLE public.planning_transcripts
  ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS recording_id uuid REFERENCES public.planning_recordings(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_at timestamptz;

UPDATE public.planning_transcripts SET created_at = updated_at WHERE created_at IS NULL;
ALTER TABLE public.planning_transcripts ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.planning_transcripts ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.planning_transcripts ALTER COLUMN planning_id SET NOT NULL;

-- A chave deixa de ser o planning (uma só) e passa a ser a parte.
DO $$
DECLARE
  pk text;
BEGIN
  SELECT c.conname INTO pk
    FROM pg_constraint c
   WHERE c.conrelid = 'public.planning_transcripts'::regclass
     AND c.contype = 'p'
     AND c.conkey = ARRAY[(
       SELECT a.attnum FROM pg_attribute a
        WHERE a.attrelid = 'public.planning_transcripts'::regclass AND a.attname = 'planning_id'
     )]::int2[];
  IF pk IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.planning_transcripts DROP CONSTRAINT %I', pk);
    ALTER TABLE public.planning_transcripts ADD PRIMARY KEY (id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS planning_transcripts_group_idx
  ON public.planning_transcripts (planning_id, project_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS planning_transcripts_recording_idx
  ON public.planning_transcripts (recording_id) WHERE recording_id IS NOT NULL;

COMMENT ON TABLE public.planning_transcripts IS
  'Partes da transcrição da reunião do planning, por projeto (project_id NULL = Assuntos gerais). Só Admin. O áudio nunca fica guardado aqui.';

-- ============================================================
-- 3. Gravação de um projeto
-- ============================================================

ALTER TABLE public.planning_recordings
  ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.planning_recordings.project_id IS
  'Projeto da pauta a que a gravação pertence (NULL = Assuntos gerais).';

-- Todos os pedaços prontos: junta o texto e grava como uma PARTE nova da transcrição do
-- projeto da gravação (não apaga as outras partes). Algum pedaço sem saída (3 erros): a
-- gravação fica com erro, explicando qual.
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

  INSERT INTO public.planning_transcripts (planning_id, project_id, recording_id, source, file_name, content)
  VALUES (r.planning_id, r.project_id, r.id, 'audio', r.file_name, coalesce(nullif(full_text, ''), '[sem fala]'))
  ON CONFLICT (recording_id) WHERE recording_id IS NOT NULL DO UPDATE
    SET content = excluded.content, file_name = excluded.file_name, project_id = excluded.project_id;

  UPDATE public.planning_recordings SET status = 'done', finished_at = now(), error = NULL WHERE id = _recording_id;
  RETURN 'done';
END;
$$;

REVOKE ALL ON FUNCTION public.finish_recording_if_ready(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_recording_if_ready(uuid) TO service_role;

-- ============================================================
-- 4. IA por projeto
-- ============================================================

ALTER TABLE public.planning_ai_jobs
  ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.planning_ai_jobs.project_id IS
  'Projeto da pauta que a IA leu (NULL = Assuntos gerais ou, nos pedidos antigos, a reunião inteira).';

CREATE INDEX IF NOT EXISTS planning_ai_jobs_group_idx
  ON public.planning_ai_jobs (planning_id, project_id, created_at DESC);

-- Projetos da pauta com transcrição nova que a IA ainda não leu. Espera 30 s depois da
-- última parte (outra pode estar chegando) e espera as gravações daquele projeto que
-- ainda estão sendo enviadas ou transcritas.
CREATE OR REPLACE FUNCTION public.planning_ai_due()
RETURNS TABLE (planning_id uuid, project_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.planning_id, t.project_id
    FROM public.planning_transcripts t
    JOIN public.weekly_plannings p ON p.id = t.planning_id AND p.status = 'preparing'
   GROUP BY t.planning_id, t.project_id
  HAVING max(t.updated_at) < now() - interval '30 seconds'
     AND max(t.updated_at) > coalesce((
           SELECT max(j.created_at) FROM public.planning_ai_jobs j
            WHERE j.planning_id = t.planning_id AND j.project_id IS NOT DISTINCT FROM t.project_id
         ), '-infinity'::timestamptz)
     AND NOT EXISTS (
           SELECT 1 FROM public.planning_recordings r
            WHERE r.planning_id = t.planning_id AND r.project_id IS NOT DISTINCT FROM t.project_id
              AND r.status IN ('uploading', 'queued')
         );
$$;

REVOKE ALL ON FUNCTION public.planning_ai_due() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.planning_ai_due() TO service_role;

COMMIT;

-- ============================================================
-- 5. Agendamento: também roda quando há projeto esperando a leitura
-- ============================================================

DO $$
BEGIN
  PERFORM cron.unschedule('planning-ai');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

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
    AND (
      EXISTS (
        SELECT 1 FROM public.planning_ai_jobs
         WHERE status = 'queued'
            OR (status = 'merging' AND updated_at < now() - interval '1 minute')
      )
      OR EXISTS (SELECT 1 FROM public.planning_ai_due())
    );
  $cron$
);

NOTIFY pgrst, 'reload schema';
