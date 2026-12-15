-- Desfaz 20270103000000_semanal_e_teste.sql. Apaga as frases do semanal e as respostas do Teste.
BEGIN;
DO $mig$
DECLARE
  def text := pg_get_functiondef('public.list_qa_tasks()'::regprocedure);
BEGIN
  EXECUTE regexp_replace(def, 'CASE WHEN admin OR qa OR pr\.user_id = me\s+OR \(t\.project_id IS NOT NULL AND public\.is_project_member\(t\.project_id, me\)\)\s+THEN t\.qa_brief END AS qa_brief,', '');
END
$mig$;
ALTER TABLE public.roadmap_items DROP COLUMN IF EXISTS qa_brief;
ALTER TABLE public.report_settings DROP COLUMN IF EXISTS weekly_content;
ALTER TABLE public.projects DROP COLUMN IF EXISTS hide_from_weekly;
COMMIT;
NOTIFY pgrst, 'reload schema';
