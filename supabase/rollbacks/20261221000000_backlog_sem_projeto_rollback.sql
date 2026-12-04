-- Desfaz 20261221000000_backlog_sem_projeto.sql.
-- Atenção: apaga os itens que estiverem no Backlog sem projeto.

BEGIN;

DROP FUNCTION IF EXISTS public.transfer_user_data(uuid, uuid);
DROP FUNCTION IF EXISTS public.move_planning_week(uuid, date);
DROP FUNCTION IF EXISTS public.pull_inbox_to_planning(uuid[]);
DROP FUNCTION IF EXISTS public.create_project_from_inbox(text, text, uuid[]);
DROP FUNCTION IF EXISTS public.move_inbox_item_to_project(uuid, uuid);
DROP FUNCTION IF EXISTS public.send_drafts_to_inbox(uuid[]);
DROP FUNCTION IF EXISTS public.can_use_project(uuid, uuid);
DROP TABLE IF EXISTS public.inbox_items;
DROP FUNCTION IF EXISTS public.touch_inbox_item();

COMMIT;

NOTIFY pgrst, 'reload schema';
