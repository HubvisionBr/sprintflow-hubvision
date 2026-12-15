-- Desfaz 20270101000000_reacoes.sql (as reações já mandadas são apagadas)
BEGIN;
DROP FUNCTION IF EXISTS public.team_reactions_summary(date, date);
DROP FUNCTION IF EXISTS public.mark_reactions_seen(uuid[]);
DROP FUNCTION IF EXISTS public.my_unseen_reactions();
DROP FUNCTION IF EXISTS public.send_reaction(uuid, text);
DROP TABLE IF EXISTS public.team_reactions;
DROP FUNCTION IF EXISTS public.team_reactions_keep_people();
ALTER TABLE public.profiles DROP COLUMN IF EXISTS reactions_enabled;
COMMIT;

NOTIFY pgrst, 'reload schema';
