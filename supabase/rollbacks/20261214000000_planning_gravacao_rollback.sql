-- Desfaz 20261214000000_planning_gravacao.sql.
-- Apaga a fila e as gravações (as transcrições já prontas continuam em planning_transcripts),
-- a configuração da IA e a chave guardada no cofre. Os arquivos que sobrarem no bucket
-- planning-audio precisam ser apagados pelo painel (Storage) antes de remover o bucket.

DO $$
BEGIN
  PERFORM cron.unschedule('planning-transcribe');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

BEGIN;

DROP FUNCTION IF EXISTS public.verify_planning_transcribe_cron_secret(text);
DELETE FROM vault.secrets WHERE name IN ('planning_transcribe_cron_secret', 'ai_transcribe_api_key');

DROP FUNCTION IF EXISTS public.finish_recording_if_ready(uuid);
DROP FUNCTION IF EXISTS public.claim_audio_chunks(integer);
DROP TABLE IF EXISTS public.planning_audio_chunks;
DROP TABLE IF EXISTS public.planning_recordings;

DROP POLICY IF EXISTS "Admins manage planning audio" ON storage.objects;
DELETE FROM storage.buckets
 WHERE id = 'planning-audio'
   AND NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'planning-audio');

DROP FUNCTION IF EXISTS public.ai_transcribe_key();
DROP FUNCTION IF EXISTS public.set_ai_transcribe_key(text);
DROP TABLE IF EXISTS public.ai_settings;
DROP FUNCTION IF EXISTS public.touch_ai_settings();

COMMIT;

NOTIFY pgrst, 'reload schema';
