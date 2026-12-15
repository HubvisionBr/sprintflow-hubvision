-- Desfaz 20270104000000_teste_respostas_obrigatorias.sql.
BEGIN;
DROP TRIGGER IF EXISTS roadmap_item_testing_qb_brief_trg ON public.roadmap_items;
DROP FUNCTION IF EXISTS public.roadmap_item_qa_brief_guard();
COMMIT;
