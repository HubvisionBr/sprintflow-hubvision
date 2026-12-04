-- Desfaz a migration 20261201000000_minutos_apontados.sql.
-- Fica fora de supabase/migrations de propósito: a CLI nunca roda isto sozinha.
--
-- Parte A (padrão): volta a exigir HORAS ao concluir e desliga a sincronização.
-- As colunas de minutos ficam no banco, sem uso, e nenhum dado se perde.
-- actual_hours e estimated_hours continuam com os valores certos (o gatilho as manteve).
-- As funções de foto da sprint continuam gravando também os minutos: inofensivo.
--
-- ATENÇÃO: depois do rollback, o app novo (que grava só minutos) para de preencher as
-- horas. Faça o rollback junto com a volta do frontend para a versão em horas.
--
-- Parte B (opcional, DESTRUTIVA): apaga as colunas de minutos.

BEGIN;

-- ---------- Parte A ----------

DROP TRIGGER IF EXISTS roadmap_item_sync_minutes_trg ON public.roadmap_items;
DROP FUNCTION IF EXISTS public.sync_roadmap_item_minutes();

-- validate_roadmap_item como na Onda 1 (20261126000000_onda1_fundacao.sql)
CREATE OR REPLACE FUNCTION public.validate_roadmap_item()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.difficulty_level IS NOT NULL
       AND NEW.difficulty_level NOT IN ('easy', 'medium', 'hard') THEN
        RAISE EXCEPTION 'difficulty_level deve ser easy, medium ou hard';
    END IF;

    IF NEW.task_type IS NOT NULL
       AND NEW.task_type NOT IN ('BE', 'FE', 'DB', 'N8N') THEN
        RAISE EXCEPTION 'task_type deve ser BE, FE, DB ou N8N';
    END IF;

    IF NEW.status = 'done' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'done') THEN
        IF NEW.actual_hours IS NULL OR NEW.actual_hours <= 0 THEN
            RAISE EXCEPTION 'Informe quantas horas foram gastas para concluir a tarefa.'
                USING ERRCODE = '23514';
        END IF;

        IF auth.uid() IS NOT NULL
           AND NOT public.can_complete_roadmap_item(auth.uid(), NEW.user_id, NEW.assignee_id, NEW.project_id, NEW.sprint_id) THEN
            RAISE EXCEPTION 'Só o criador, o responsável, o dono do projeto ou da sprint, ou um admin pode concluir esta tarefa.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

COMMIT;

-- ---------- Parte B (DESTRUTIVA, opcional) ----------
-- ALTER TABLE public.roadmap_items
--   DROP CONSTRAINT IF EXISTS roadmap_items_actual_minutes_check,
--   DROP CONSTRAINT IF EXISTS roadmap_items_estimated_minutes_check,
--   DROP COLUMN IF EXISTS actual_minutes,
--   DROP COLUMN IF EXISTS estimated_minutes;
-- NOTIFY pgrst, 'reload schema';
