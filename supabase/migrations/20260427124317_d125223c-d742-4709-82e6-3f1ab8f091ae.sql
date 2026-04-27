-- Roadmap items: novos campos
ALTER TABLE public.roadmap_items
  ADD COLUMN IF NOT EXISTS sprint_id uuid REFERENCES public.sprints(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS assignee_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS start_date timestamp with time zone,
  ADD COLUMN IF NOT EXISTS due_date timestamp with time zone,
  ADD COLUMN IF NOT EXISTS estimated_hours numeric,
  ADD COLUMN IF NOT EXISTS difficulty_level text;

-- Validação do difficulty_level via trigger (evita CHECK imutável restritivo)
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
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_roadmap_item_trigger ON public.roadmap_items;
CREATE TRIGGER validate_roadmap_item_trigger
BEFORE INSERT OR UPDATE ON public.roadmap_items
FOR EACH ROW EXECUTE FUNCTION public.validate_roadmap_item();

-- Índices para performance
CREATE INDEX IF NOT EXISTS idx_roadmap_items_sprint_id ON public.roadmap_items(sprint_id);
CREATE INDEX IF NOT EXISTS idx_roadmap_items_assignee_id ON public.roadmap_items(assignee_id);

-- Sprints: finished_at
ALTER TABLE public.sprints
  ADD COLUMN IF NOT EXISTS finished_at timestamp with time zone;

-- Cascata de projetos -> sprints e roadmap_items
-- Como project_id atualmente não tem FK formal, criamos uma com ON DELETE CASCADE
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sprints_project_id_fkey'
  ) THEN
    ALTER TABLE public.sprints
      ADD CONSTRAINT sprints_project_id_fkey
      FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'roadmap_items_project_id_fkey'
  ) THEN
    ALTER TABLE public.roadmap_items
      ADD CONSTRAINT roadmap_items_project_id_fkey
      FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;
  END IF;
END $$;