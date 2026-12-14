-- Desfaz 20261228000000_qa_arrastar.sql
BEGIN;
DROP FUNCTION IF EXISTS public.qa_reopen(uuid, text);
DROP FUNCTION IF EXISTS public.qa_stop_test(uuid);
COMMIT;

NOTIFY pgrst, 'reload schema';
