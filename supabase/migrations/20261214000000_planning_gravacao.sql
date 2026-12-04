-- Gravação da reunião transcrita pela IA (Etapa 2B do Planning semanal).
--
--   1. ai_settings (linha única, só Admin): IA ligada/desligada, fornecedor da transcrição
--      (openai, google ou openai_compatible), modelo e endereço (só no "compatível"). A
--      CHAVE fica no cofre (vault, segredo ai_transcribe_api_key): set_ai_transcribe_key
--      grava; a tela só vê o final (key_hint). Só a edge function lê a chave.
--   2. Bucket privado planning-audio: os pedaços de áudio (Ogg Opus, ~10 min cada) que o
--      navegador prepara. Só Admin envia; a edge function apaga cada pedaço depois de
--      transcrever.
--   3. planning_recordings / planning_audio_chunks: a gravação e a fila dos pedaços
--      (uploaded → processing → done | error). Quando todos ficam prontos, o texto vira a
--      transcrição do planning (planning_transcripts, source = audio).
--   4. pg_cron a cada minuto chama a edge function planning-transcribe, só se a IA estiver
--      ligada e houver pedaço esperando.
--
-- Depende de 20261213000000_planning_transcricao.sql.
-- Rollback em supabase/rollbacks/20261214000000_planning_gravacao_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Configuração da IA
-- ============================================================

CREATE TABLE IF NOT EXISTS public.ai_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  transcribe_provider text NOT NULL DEFAULT 'openai'
    CHECK (transcribe_provider IN ('openai', 'google', 'openai_compatible')),
  transcribe_model text NOT NULL DEFAULT 'whisper-1',
  transcribe_base_url text,
  key_hint text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

COMMENT ON TABLE public.ai_settings IS
  'Configuração da IA (linha única, só Admin). A chave fica no vault (ai_transcribe_api_key), nunca aqui.';

INSERT INTO public.ai_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.ai_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read ai settings" ON public.ai_settings;
CREATE POLICY "Admins read ai settings" ON public.ai_settings FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins update ai settings" ON public.ai_settings;
CREATE POLICY "Admins update ai settings" ON public.ai_settings FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

REVOKE ALL ON public.ai_settings FROM authenticated, anon;
GRANT SELECT ON public.ai_settings TO authenticated;
GRANT UPDATE (enabled, transcribe_provider, transcribe_model, transcribe_base_url) ON public.ai_settings TO authenticated;
GRANT ALL ON public.ai_settings TO service_role;

CREATE OR REPLACE FUNCTION public.touch_ai_settings()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS ai_settings_touch_trg ON public.ai_settings;
CREATE TRIGGER ai_settings_touch_trg
  BEFORE UPDATE ON public.ai_settings
  FOR EACH ROW EXECUTE FUNCTION public.touch_ai_settings();

-- Grava (ou apaga, com texto vazio) a chave da IA no cofre. Devolve o final da chave.
CREATE OR REPLACE FUNCTION public.set_ai_transcribe_key(_key text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  k text := btrim(coalesce(_key, ''));
  sid uuid;
  hint text;
BEGIN
  PERFORM public.assert_admin();
  SELECT id INTO sid FROM vault.secrets WHERE name = 'ai_transcribe_api_key';
  IF k = '' THEN
    IF sid IS NOT NULL THEN
      DELETE FROM vault.secrets WHERE id = sid;
    END IF;
    UPDATE public.ai_settings SET key_hint = NULL WHERE id;
    RETURN NULL;
  END IF;
  IF char_length(k) < 8 THEN
    RAISE EXCEPTION 'Essa chave parece curta demais.' USING ERRCODE = '23514';
  END IF;
  IF sid IS NULL THEN
    PERFORM vault.create_secret(k, 'ai_transcribe_api_key', 'Chave da IA de transcrição (Planning semanal)');
  ELSE
    PERFORM vault.update_secret(sid, k);
  END IF;
  hint := '••••' || right(k, 4);
  UPDATE public.ai_settings SET key_hint = hint WHERE id;
  RETURN hint;
END;
$$;

REVOKE ALL ON FUNCTION public.set_ai_transcribe_key(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_ai_transcribe_key(text) TO authenticated;

-- Só a edge function (service_role) lê a chave.
CREATE OR REPLACE FUNCTION public.ai_transcribe_key()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'ai_transcribe_api_key' LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.ai_transcribe_key() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_transcribe_key() TO service_role;

-- ============================================================
-- 2. Bucket dos pedaços de áudio
-- ============================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('planning-audio', 'planning-audio', false, 26214400, ARRAY['audio/ogg'])
ON CONFLICT (id) DO UPDATE
  SET public = false, file_size_limit = 26214400, allowed_mime_types = ARRAY['audio/ogg'];

DROP POLICY IF EXISTS "Admins manage planning audio" ON storage.objects;
CREATE POLICY "Admins manage planning audio" ON storage.objects FOR ALL TO authenticated
USING (bucket_id = 'planning-audio' AND public.has_role(auth.uid(), 'admin'))
WITH CHECK (bucket_id = 'planning-audio' AND public.has_role(auth.uid(), 'admin'));

-- ============================================================
-- 3. Gravações e fila
-- ============================================================

CREATE TABLE IF NOT EXISTS public.planning_recordings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  planning_id uuid NOT NULL REFERENCES public.weekly_plannings(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  file_size bigint NOT NULL DEFAULT 0,
  duration_seconds integer,
  chunk_count integer,
  status text NOT NULL DEFAULT 'uploading'
    CHECK (status IN ('uploading', 'queued', 'done', 'error')),
  error text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

COMMENT ON TABLE public.planning_recordings IS
  'Gravação da reunião do planning, dividida em pedaços para a IA transcrever. Só Admin.';

CREATE INDEX IF NOT EXISTS planning_recordings_planning_idx ON public.planning_recordings (planning_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.planning_audio_chunks (
  recording_id uuid NOT NULL REFERENCES public.planning_recordings(id) ON DELETE CASCADE,
  idx integer NOT NULL CHECK (idx >= 0),
  start_seconds integer NOT NULL CHECK (start_seconds >= 0),
  duration_seconds integer NOT NULL CHECK (duration_seconds >= 0),
  storage_path text NOT NULL,
  status text NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'processing', 'done', 'error')),
  attempts integer NOT NULL DEFAULT 0,
  text text,
  error text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (recording_id, idx)
);

COMMENT ON TABLE public.planning_audio_chunks IS
  'Fila de pedaços de áudio (~10 min). A edge function planning-transcribe transcreve e apaga o arquivo.';

CREATE INDEX IF NOT EXISTS planning_audio_chunks_waiting_idx
  ON public.planning_audio_chunks (updated_at) WHERE status IN ('uploaded', 'processing', 'error');

ALTER TABLE public.planning_recordings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planning_audio_chunks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage recordings" ON public.planning_recordings;
CREATE POLICY "Admins manage recordings" ON public.planning_recordings FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins manage audio chunks" ON public.planning_audio_chunks;
CREATE POLICY "Admins manage audio chunks" ON public.planning_audio_chunks FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

REVOKE ALL ON public.planning_recordings FROM authenticated, anon;
REVOKE ALL ON public.planning_audio_chunks FROM authenticated, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.planning_recordings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.planning_audio_chunks TO authenticated;
GRANT ALL ON public.planning_recordings TO service_role;
GRANT ALL ON public.planning_audio_chunks TO service_role;

-- A edge function pega pedaços sem dois processos pegarem o mesmo. Pedaço "processando"
-- há mais de 5 minutos (função caiu) volta para a fila; com erro, tenta até 3 vezes.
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

-- Todos os pedaços prontos: junta o texto, grava como transcrição do planning e fecha.
-- Algum pedaço sem saída (3 erros): a gravação fica com erro, explicando qual.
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

-- ============================================================
-- 4. Segredo do pg_cron
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'planning_transcribe_cron_secret') THEN
    PERFORM vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'planning_transcribe_cron_secret',
      'Autentica o pg_cron na edge function planning-transcribe'
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.verify_planning_transcribe_cron_secret(_secret text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM vault.decrypted_secrets
    WHERE name = 'planning_transcribe_cron_secret' AND decrypted_secret = _secret
  );
$$;

REVOKE ALL ON FUNCTION public.verify_planning_transcribe_cron_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_planning_transcribe_cron_secret(text) TO service_role;

COMMIT;

-- ============================================================
-- 5. Agendamento (fora da transação, como os outros)
-- ============================================================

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
