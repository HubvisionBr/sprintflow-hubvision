-- Desfaz a migration 20261207000000_movimentacoes.sql.
-- Fica fora de supabase/migrations de propósito: a CLI nunca roda isto sozinha.
--
-- Parte A (padrão): para de gravar movimentações e libera a troca de sprint sem
-- justificativa. O registro já gravado fica (só leitura).
-- complete_sprint continua na versão nova, que também funciona sem os gatilhos
-- (a justificativa que ele escreve só deixa de ser lida).
-- Parte B (opcional, DESTRUTIVA): apaga o registro.

BEGIN;

DROP TRIGGER IF EXISTS roadmap_item_sprint_move_guard_trg ON public.roadmap_items;
DROP TRIGGER IF EXISTS task_events_trg ON public.roadmap_items;
DROP TRIGGER IF EXISTS task_impediment_events_trg ON public.task_impediments;
DROP FUNCTION IF EXISTS public.guard_sprint_move();
DROP FUNCTION IF EXISTS public.track_task_events();
DROP FUNCTION IF EXISTS public.track_impediment_events();

COMMIT;

-- ---------- Parte B (DESTRUTIVA, opcional) ----------
-- DROP FUNCTION IF EXISTS public.move_task_to_sprint(uuid, uuid, text);
-- DROP FUNCTION IF EXISTS public.log_task_event(public.roadmap_items, text, text, text, text, text, text);
-- DROP FUNCTION IF EXISTS public.current_move_reason();
-- DROP FUNCTION IF EXISTS public.sprint_label(uuid);
-- DROP TABLE IF EXISTS public.task_events;
-- NOTIFY pgrst, 'reload schema';
