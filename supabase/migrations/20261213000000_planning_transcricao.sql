-- Transcrição da reunião do planning (Etapa 2A).
--
--   planning_transcripts: o texto da reunião de cada planning (uma versão por planning:
--   trocar substitui). Veio de onde: colado (paste), arquivo .txt/.vtt/.docx (file) ou,
--   na Etapa 2B, da gravação transcrita pela IA (audio). Só o Admin lê e escreve.
--   O texto fica enquanto o planning existir (apagar o planning apaga a transcrição).
--
-- Depende de 20261211000000_planning_semanal.sql.
-- Rollback em supabase/rollbacks/20261213000000_planning_transcricao_rollback.sql.

BEGIN;

CREATE TABLE IF NOT EXISTS public.planning_transcripts (
  planning_id uuid PRIMARY KEY REFERENCES public.weekly_plannings(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('paste', 'file', 'audio')),
  file_name text,
  content text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 2000000),
  created_by uuid DEFAULT auth.uid(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.planning_transcripts IS
  'Transcrição da reunião de cada planning (texto). Só Admin. O áudio nunca fica guardado aqui.';

CREATE OR REPLACE FUNCTION public.touch_planning_transcript()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.created_by := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS planning_transcripts_touch_trg ON public.planning_transcripts;
CREATE TRIGGER planning_transcripts_touch_trg
  BEFORE INSERT OR UPDATE ON public.planning_transcripts
  FOR EACH ROW EXECUTE FUNCTION public.touch_planning_transcript();

ALTER TABLE public.planning_transcripts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage planning transcripts" ON public.planning_transcripts;
CREATE POLICY "Admins manage planning transcripts" ON public.planning_transcripts FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

REVOKE ALL ON public.planning_transcripts FROM authenticated, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.planning_transcripts TO authenticated;
GRANT ALL ON public.planning_transcripts TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
