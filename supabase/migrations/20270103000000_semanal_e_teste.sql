-- Relatório semanal automático e roteiro do Teste (QA): só colunas novas. Nada do que existe
-- muda de comportamento, então pode rodar antes de publicar o site.
--
--   1. projects.hide_from_weekly: o semanal passa a mostrar todo projeto com entrega na
--      semana; esta marca esconde um projeto. (in_weekly_report deixa de ser usada.)
--   2. report_settings.weekly_content: frases por projeto e texto complementar do PDF,
--      com a semana a que pertencem: { week, phrases: { <projeto>: texto }, highlights }.
--   3. roadmap_items.qa_brief: o que o dev responde ao enviar para teste:
--      { what, where, steps, attention, fixed }.
--   4. list_qa_tasks devolve qa_brief, para o QA ver no quadro Teste.
--
-- A trava que torna as respostas obrigatórias no banco vem em 20270104000000, depois que o
-- site novo estiver no ar.
-- Pode rodar mais de uma vez.
-- Rollback em supabase/rollbacks/20270103000000_semanal_e_teste_rollback.sql.

BEGIN;

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS hide_from_weekly boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.projects.hide_from_weekly IS
  'Quando true, o projeto não aparece no relatório semanal do grupo geral.';

ALTER TABLE public.report_settings
  ADD COLUMN IF NOT EXISTS weekly_content jsonb;
COMMENT ON COLUMN public.report_settings.weekly_content IS
  'Semanal: textos revisados { week, phrases, highlights }. Só valem para a semana indicada.';

ALTER TABLE public.roadmap_items
  ADD COLUMN IF NOT EXISTS qa_brief jsonb;
COMMENT ON COLUMN public.roadmap_items.qa_brief IS
  'Respostas do dev ao enviar para teste: { what, where, steps, attention, fixed }.';

-- list_qa_tasks: mesma função que está no banco, com qa_brief junto da descrição (e com a
-- mesma regra de quem pode ler). Trocada no texto da função para não recuar versões.
DO $mig$
DECLARE
  def text := pg_get_functiondef('public.list_qa_tasks()'::regprocedure);
  mark constant text := 'THEN t.description END AS description,';
  added constant text := 'THEN t.description END AS description,
                   CASE WHEN admin OR qa OR pr.user_id = me
                             OR (t.project_id IS NOT NULL AND public.is_project_member(t.project_id, me))
                        THEN t.qa_brief END AS qa_brief,';
BEGIN
  IF position('t.qa_brief' IN def) = 0 THEN
    IF position(mark IN def) = 0 THEN
      RAISE EXCEPTION 'list_qa_tasks mudou: não achei onde incluir qa_brief.';
    END IF;
    EXECUTE replace(def, mark, added);
  END IF;
END
$mig$;

COMMIT;

NOTIFY pgrst, 'reload schema';
