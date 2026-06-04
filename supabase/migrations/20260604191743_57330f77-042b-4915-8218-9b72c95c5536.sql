ALTER TABLE public.roadmap_items ADD COLUMN IF NOT EXISTS task_type text;

CREATE OR REPLACE FUNCTION public.validate_roadmap_item()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.difficulty_level IS NOT NULL
     AND NEW.difficulty_level NOT IN ('easy', 'medium', 'hard') THEN
    RAISE EXCEPTION 'difficulty_level deve ser easy, medium ou hard';
  END IF;
  IF NEW.task_type IS NOT NULL
     AND NEW.task_type NOT IN ('BE','FE','DB','N8N') THEN
    RAISE EXCEPTION 'task_type deve ser BE, FE, DB ou N8N';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS validate_roadmap_item_trigger ON public.roadmap_items;
CREATE TRIGGER validate_roadmap_item_trigger
BEFORE INSERT OR UPDATE ON public.roadmap_items
FOR EACH ROW EXECUTE FUNCTION public.validate_roadmap_item();