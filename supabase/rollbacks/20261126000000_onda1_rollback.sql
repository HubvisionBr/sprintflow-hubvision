-- Desfaz a migration 20261126000000_onda1_fundacao.sql.
-- Fica fora de supabase/migrations de propósito: a CLI nunca roda isto sozinha.
--
-- Parte A (padrão): desliga os comportamentos novos e devolve as validações antigas.
-- As colunas novas ficam no banco, sem uso, e nenhum dado se perde. O app continua
-- funcionando, porque a tela lê essas colunas com "*" e trata a ausência delas.
--
-- Parte B (opcional, DESTRUTIVA): apaga as colunas e a tabela do contador. Perde as
-- chaves (PC-12), as datas do fluxo e as fotos das sprints. Só rode se tiver certeza.

BEGIN;

-- ---------- Parte A ----------

DROP TRIGGER IF EXISTS track_roadmap_item_trg ON public.roadmap_items;
DROP TRIGGER IF EXISTS projects_task_prefix_trg ON public.projects;

DO $$
BEGIN
  PERFORM cron.unschedule('sprint-start-snapshot');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

-- validate_roadmap_item como estava (20260918000000_require_actual_hours_on_done.sql)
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

    IF NEW.status = 'done'
       AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'done')
       AND (NEW.actual_hours IS NULL OR NEW.actual_hours <= 0) THEN
        RAISE EXCEPTION 'Informe quantas horas foram gastas para concluir a tarefa.'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

-- validate_roadmap_item_dependency exatamente como estava no banco antes da Onda 1
-- (conferida pelo precheck em 26/11/2026; difere do arquivo 20260730134539 nas mensagens)
CREATE OR REPLACE FUNCTION public.validate_roadmap_item_dependency()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
    dep_status text;
    dep_project uuid;
    has_cycle boolean;
BEGIN
    IF NEW.depends_on_task_id IS NOT NULL THEN
        IF NEW.depends_on_task_id = NEW.id THEN
            RAISE EXCEPTION 'Dependência inválida: uma tarefa não pode depender de si mesma.'
                USING ERRCODE = '23514';
        END IF;

        SELECT ri.status, ri.project_id
          INTO dep_status, dep_project
          FROM public.roadmap_items ri
         WHERE ri.id = NEW.depends_on_task_id;

        IF dep_status IS NULL THEN
            RAISE EXCEPTION 'Dependência inválida ou tarefa bloqueadora não encontrada.'
                USING ERRCODE = '23514';
        END IF;

        IF dep_project IS DISTINCT FROM NEW.project_id THEN
            RAISE EXCEPTION 'Dependência inválida: tarefas devem pertencer ao mesmo projeto.'
                USING ERRCODE = '23514';
        END IF;

        -- Detecção de ciclos via CTE recursiva
        WITH RECURSIVE chain AS (
            SELECT NEW.depends_on_task_id AS id, 1 AS depth
            UNION ALL
            SELECT ri.depends_on_task_id, c.depth + 1
              FROM public.roadmap_items ri
              JOIN chain c ON ri.id = c.id
             WHERE ri.depends_on_task_id IS NOT NULL
               AND c.depth < 100
        )
        SELECT EXISTS (SELECT 1 FROM chain WHERE chain.id = NEW.id) INTO has_cycle;

        IF has_cycle THEN
            RAISE EXCEPTION 'Dependência circular detectada entre tarefas.'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    -- Bloqueia transição de status se dependência não estiver concluída
    IF TG_OP = 'UPDATE'
       AND NEW.status IS DISTINCT FROM OLD.status
       AND OLD.status = 'backlog'
       AND NEW.status <> 'backlog'
       AND NEW.depends_on_task_id IS NOT NULL THEN

        SELECT ri.status INTO dep_status
          FROM public.roadmap_items ri
         WHERE ri.id = NEW.depends_on_task_id;

        IF dep_status IS DISTINCT FROM 'done' THEN
            RAISE EXCEPTION 'Dependência inválida ou tarefa bloqueadora não concluída.'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.validate_roadmap_item_dependency() FROM PUBLIC, anon, authenticated;

-- Sem complete_sprint, a tela volta sozinha a encerrar a sprint do jeito antigo.
DROP FUNCTION IF EXISTS public.complete_sprint(uuid, text, uuid);
DROP FUNCTION IF EXISTS public.snapshot_started_sprints();
DROP FUNCTION IF EXISTS public.sprint_scope_snapshot(uuid);
DROP FUNCTION IF EXISTS public.track_roadmap_item();
DROP FUNCTION IF EXISTS public.set_project_task_prefix();
DROP FUNCTION IF EXISTS public.can_complete_roadmap_item(uuid, uuid, uuid, uuid, uuid);

COMMIT;

-- ---------- Parte B (opcional, DESTRUTIVA) ----------
-- Tire os comentários abaixo só se quiser apagar também os dados da Onda 1.
--
-- BEGIN;
-- DROP INDEX IF EXISTS public.projects_task_prefix_key;
-- DROP INDEX IF EXISTS public.roadmap_items_project_number_key;
-- DROP INDEX IF EXISTS public.roadmap_items_open_status_changed_idx;
-- DROP TABLE IF EXISTS public.project_task_counters;
-- DROP FUNCTION IF EXISTS public.make_task_prefix(text, uuid);
-- ALTER TABLE public.projects DROP COLUMN IF EXISTS task_prefix;
-- ALTER TABLE public.roadmap_items
--   DROP COLUMN IF EXISTS task_number,
--   DROP COLUMN IF EXISTS started_at,
--   DROP COLUMN IF EXISTS completed_at,
--   DROP COLUMN IF EXISTS status_changed_at,
--   DROP COLUMN IF EXISTS carry_over_count,
--   DROP COLUMN IF EXISTS added_after_sprint_start;
-- ALTER TABLE public.sprints
--   DROP COLUMN IF EXISTS start_snapshot,
--   DROP COLUMN IF EXISTS close_snapshot;
-- COMMIT;
