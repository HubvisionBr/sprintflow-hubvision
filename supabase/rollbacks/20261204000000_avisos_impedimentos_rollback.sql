-- Desfaz a migration 20261204000000_avisos_impedimentos.sql (volta para a Fase 2).
-- Fica fora de supabase/migrations de propósito: a CLI nunca roda isto sozinha.
--
-- Os avisos deixam de ser criados. A tabela notifications e a coluna blocking_user_id
-- ficam (sem uso); a Parte B, opcional, apaga.
-- Depois deste rollback, rode de novo as seções 2 e 3 de
-- supabase/migrations/20261203000000_impedimentos_demanda.sql para voltar
-- create_impediment_demand e block_roadmap_item (5 parâmetros) à versão da Fase 2.

BEGIN;

DO $$
BEGIN
  PERFORM cron.unschedule('notifications-cleanup');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DROP TRIGGER IF EXISTS task_impediment_resolved_notify_trg ON public.task_impediments;
DROP FUNCTION IF EXISTS public.notify_impediment_resolved();
DROP FUNCTION IF EXISTS public.block_roadmap_item(uuid, text, text, uuid, text, uuid, uuid);

COMMIT;

-- Agora rode as seções 2 e 3 de 20261203000000_impedimentos_demanda.sql.
-- Só depois disso apague as funções auxiliares (create_impediment_demand da Fase 2 não as usa):
-- DROP FUNCTION IF EXISTS public.notify_user(uuid, text, text, text, uuid);
-- DROP FUNCTION IF EXISTS public.person_short_name(uuid);

-- ---------- Parte B (opcional, DESTRUTIVA) ----------
-- DROP TABLE IF EXISTS public.notifications;
-- ALTER TABLE public.task_impediments DROP COLUMN IF EXISTS blocking_user_id;
-- NOTIFY pgrst, 'reload schema';
