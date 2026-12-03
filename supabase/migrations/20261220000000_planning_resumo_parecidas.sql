-- Planning: resumo e decisões por projeto + tarefas parecidas (Etapa 3B).
--
--   1. planning_meeting_notes: o resumo e as decisões da reunião de cada projeto da pauta
--      (project_id NULL = Assuntos gerais). A IA escreve ai_summary/ai_decisions na mesma
--      leitura que sugere as atividades. O Admin pode editar: a versão editada fica em
--      summary/decisions (NULL = usar a da IA) e prevalece quando a IA ler de novo.
--      Vai no começo do PDF da ata.
--   2. planning_drafts.similar_ignored: tarefas (ou outras atividades do planning) que o
--      Admin marcou como "É outra" — a mesa não volta a dizer que são parecidas.
--
-- Depende de 20261217000000_planning_reuniao_por_projeto.sql.
-- Rollback em supabase/rollbacks/20261220000000_planning_resumo_parecidas_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Resumo e decisões por projeto
-- ============================================================

CREATE TABLE IF NOT EXISTS public.planning_meeting_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  planning_id uuid NOT NULL REFERENCES public.weekly_plannings(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
  ai_summary text,
  ai_decisions text[] NOT NULL DEFAULT '{}',
  ai_job_id uuid REFERENCES public.planning_ai_jobs(id) ON DELETE SET NULL,
  ai_updated_at timestamptz,
  summary text,
  decisions text[],
  edited_at timestamptz,
  edited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Um por projeto da pauta (e um para os Assuntos gerais).
CREATE UNIQUE INDEX IF NOT EXISTS planning_meeting_notes_topic_idx
  ON public.planning_meeting_notes (planning_id, coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid));

COMMENT ON TABLE public.planning_meeting_notes IS
  'Resumo e decisões da reunião do planning, por projeto (project_id NULL = Assuntos gerais). ai_* = escrito pela IA; summary/decisions = editado pelo Admin (NULL = usar o da IA). Só Admin.';

CREATE OR REPLACE FUNCTION public.touch_planning_meeting_notes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS planning_meeting_notes_touch_trg ON public.planning_meeting_notes;
CREATE TRIGGER planning_meeting_notes_touch_trg
  BEFORE UPDATE ON public.planning_meeting_notes
  FOR EACH ROW EXECUTE FUNCTION public.touch_planning_meeting_notes();

ALTER TABLE public.planning_meeting_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage planning meeting notes" ON public.planning_meeting_notes;
CREATE POLICY "Admins manage planning meeting notes" ON public.planning_meeting_notes FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

REVOKE ALL ON public.planning_meeting_notes FROM authenticated, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.planning_meeting_notes TO authenticated;
GRANT ALL ON public.planning_meeting_notes TO service_role;

-- ============================================================
-- 2. "É outra": parecidas que o Admin já descartou
-- ============================================================

ALTER TABLE public.planning_drafts
  ADD COLUMN IF NOT EXISTS similar_ignored uuid[] NOT NULL DEFAULT '{}';

COMMENT ON COLUMN public.planning_drafts.similar_ignored IS
  'Tarefas (roadmap_items) ou atividades deste planning que o Admin marcou como "É outra": a mesa não as aponta mais como parecidas.';

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Conferência: deve mostrar 1 tabela e 1 coluna.
SELECT
  (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'planning_meeting_notes') AS tabela_resumo,
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'planning_drafts' AND column_name = 'similar_ignored') AS coluna_parecidas;
