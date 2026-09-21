-- Adiciona registro de horas efetivamente gastas nas tarefas e exige o
-- preenchimento sempre que uma tarefa for movida para "done".

ALTER TABLE public.roadmap_items
  ADD COLUMN actual_hours numeric;

COMMENT ON COLUMN public.roadmap_items.actual_hours IS
  'Horas efetivamente gastas na tarefa. Obrigatório ao mover a tarefa para concluída (done).';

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

    -- Exige horas gastas ao concluir a tarefa (apenas na transição para "done")
    IF NEW.status = 'done'
       AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'done')
       AND (NEW.actual_hours IS NULL OR NEW.actual_hours <= 0) THEN
        RAISE EXCEPTION 'Informe quantas horas foram gastas para concluir a tarefa.'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;
