
CREATE TABLE public.roadmap_item_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  roadmap_item_id uuid NOT NULL REFERENCES public.roadmap_items(id) ON DELETE CASCADE,
  user_id uuid,
  action text NOT NULL,
  from_value text,
  to_value text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.roadmap_item_activity TO authenticated;
GRANT ALL ON public.roadmap_item_activity TO service_role;

ALTER TABLE public.roadmap_item_activity ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated can view activity"
  ON public.roadmap_item_activity FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated can insert activity"
  ON public.roadmap_item_activity FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

CREATE INDEX idx_roadmap_item_activity_item ON public.roadmap_item_activity(roadmap_item_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.log_roadmap_item_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.roadmap_item_activity (roadmap_item_id, user_id, action, from_value, to_value)
    VALUES (NEW.id, auth.uid(), 'created', NULL, NEW.status);
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.roadmap_item_activity (roadmap_item_id, user_id, action, from_value, to_value)
    VALUES (NEW.id, auth.uid(), 'status_change', OLD.status, NEW.status);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS roadmap_item_activity_trigger ON public.roadmap_items;
CREATE TRIGGER roadmap_item_activity_trigger
AFTER INSERT OR UPDATE OF status ON public.roadmap_items
FOR EACH ROW EXECUTE FUNCTION public.log_roadmap_item_status_change();
