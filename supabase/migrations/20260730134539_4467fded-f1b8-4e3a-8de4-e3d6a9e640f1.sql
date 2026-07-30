ALTER TABLE public.roadmap_items
  ADD COLUMN IF NOT EXISTS depends_on_task_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'roadmap_items_depends_on_task_id_fkey'
  ) THEN
    ALTER TABLE public.roadmap_items
      ADD CONSTRAINT roadmap_items_depends_on_task_id_fkey
      FOREIGN KEY (depends_on_task_id)
      REFERENCES public.roadmap_items(id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS roadmap_items_depends_on_task_id_idx
  ON public.roadmap_items (depends_on_task_id);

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
      RAISE EXCEPTION 'Dependencia invalida: uma tarefa nao pode depender de si mesma.'
        USING ERRCODE = '23514';
    END IF;

    SELECT ri.status, ri.project_id
      INTO dep_status, dep_project
      FROM public.roadmap_items ri
     WHERE ri.id = NEW.depends_on_task_id;

    IF dep_status IS NULL THEN
      RAISE EXCEPTION 'Dependencia invalida ou tarefa bloqueadora nao concluida.'
        USING ERRCODE = '23514';
    END IF;

    IF dep_project IS DISTINCT FROM NEW.project_id THEN
      RAISE EXCEPTION 'Dependencia invalida ou tarefa bloqueadora nao concluida.'
        USING ERRCODE = '23514';
    END IF;

    -- Deteccao de ciclos percorrendo a cadeia de dependencias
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
      RAISE EXCEPTION 'Dependencia circular detectada entre tarefas.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  -- Bloqueio de transicao de status enquanto a dependencia nao estiver concluida
  IF TG_OP = 'UPDATE'
     AND NEW.status IS DISTINCT FROM OLD.status
     AND OLD.status = 'backlog'
     AND NEW.status <> 'backlog'
     AND NEW.depends_on_task_id IS NOT NULL THEN
    SELECT ri.status INTO dep_status
      FROM public.roadmap_items ri
     WHERE ri.id = NEW.depends_on_task_id;

    IF dep_status IS DISTINCT FROM 'done' THEN
      RAISE EXCEPTION 'Dependencia invalida ou tarefa bloqueadora nao concluida.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS validate_roadmap_item_dependency_trg ON public.roadmap_items;
CREATE TRIGGER validate_roadmap_item_dependency_trg
BEFORE INSERT OR UPDATE ON public.roadmap_items
FOR EACH ROW EXECUTE FUNCTION public.validate_roadmap_item_dependency();