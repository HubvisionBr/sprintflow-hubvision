-- Desfaz a migration 20261202000000_impedimentos.sql.
-- Fica fora de supabase/migrations de propósito: a CLI nunca roda isto sozinha.
--
-- Parte A (padrão): devolve as tarefas impedidas para onde estavam, fecha os impedimentos
-- abertos, tira o status 'blocked' e volta os gatilhos para a versão da Onda 1.
-- A tabela task_impediments fica (só leitura), com o histórico.
--
-- Parte B (opcional, DESTRUTIVA): apaga a tabela e o histórico de impedimentos.

BEGIN;

-- ---------- Parte A ----------

-- Sem o gatilho de guarda, para poder mexer no status livremente.
DROP TRIGGER IF EXISTS roadmap_item_impediment_guard_trg ON public.roadmap_items;
DROP FUNCTION IF EXISTS public.guard_roadmap_item_impediment();
DROP FUNCTION IF EXISTS public.block_roadmap_item(uuid, text, text);
DROP FUNCTION IF EXISTS public.resolve_roadmap_item_impediment(uuid, text, text, integer);

-- Tarefas impedidas voltam para onde estavam (sem passar pela regra de dependência).
ALTER TABLE public.roadmap_items DISABLE TRIGGER validate_roadmap_item_dependency_trg;

UPDATE public.roadmap_items r
   SET status = i.previous_status
  FROM public.task_impediments i
 WHERE i.roadmap_item_id = r.id AND i.resolved_at IS NULL AND r.status = 'blocked';

UPDATE public.roadmap_items SET status = 'backlog' WHERE status = 'blocked';

ALTER TABLE public.roadmap_items ENABLE TRIGGER validate_roadmap_item_dependency_trg;

UPDATE public.task_impediments
   SET resolved_at = now(), resolution_note = coalesce(resolution_note, 'Encerrado pelo rollback da funcionalidade.')
 WHERE resolved_at IS NULL;

ALTER TABLE public.roadmap_items DROP CONSTRAINT IF EXISTS roadmap_items_status_check;
ALTER TABLE public.roadmap_items ADD CONSTRAINT roadmap_items_status_check
  CHECK (status IN ('backlog', 'in_progress', 'testing', 'done'));

-- track_roadmap_item e validate_roadmap_item_dependency: rode de novo as seções 3 e 4
-- de supabase/migrations/20261126000000_onda1_fundacao.sql (CREATE OR REPLACE das duas
-- funções). As versões novas também funcionam sem o status 'blocked', então este passo
-- é só para ficar idêntico ao que era.

COMMIT;

-- ---------- Parte B (DESTRUTIVA, opcional) ----------
-- DROP TABLE IF EXISTS public.task_impediments;
-- NOTIFY pgrst, 'reload schema';
