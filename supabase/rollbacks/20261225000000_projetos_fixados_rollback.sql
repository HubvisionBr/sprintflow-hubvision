-- Desfaz 20261225000000_projetos_fixados: apaga os projetos fixados de todo mundo e as
-- duas funções. Nenhum projeto ou tarefa é alterado.
BEGIN;
DROP FUNCTION IF EXISTS public.project_card_stats();
DROP FUNCTION IF EXISTS public.set_project_pins(uuid[]);
DROP TABLE IF EXISTS public.project_pins;
COMMIT;

NOTIFY pgrst, 'reload schema';
