
-- Timestamp trigger function
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Roadmap items
CREATE TABLE public.roadmap_items (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'backlog' CHECK (status IN ('backlog', 'planned', 'in_progress', 'done')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.roadmap_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own roadmap items" ON public.roadmap_items FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can create own roadmap items" ON public.roadmap_items FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own roadmap items" ON public.roadmap_items FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own roadmap items" ON public.roadmap_items FOR DELETE USING (auth.uid() = user_id);

CREATE TRIGGER update_roadmap_items_updated_at BEFORE UPDATE ON public.roadmap_items FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Sprints
CREATE TABLE public.sprints (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  goal TEXT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'planning' CHECK (status IN ('planning', 'active', 'completed')),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.sprints ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own sprints" ON public.sprints FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can create own sprints" ON public.sprints FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own sprints" ON public.sprints FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own sprints" ON public.sprints FOR DELETE USING (auth.uid() = user_id);

CREATE TRIGGER update_sprints_updated_at BEFORE UPDATE ON public.sprints FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Sprint items (association table)
CREATE TABLE public.sprint_items (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  sprint_id UUID NOT NULL REFERENCES public.sprints(id) ON DELETE CASCADE,
  roadmap_item_id UUID NOT NULL REFERENCES public.roadmap_items(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE (sprint_id, roadmap_item_id)
);

ALTER TABLE public.sprint_items ENABLE ROW LEVEL SECURITY;

-- RLS via join to sprints (user owns the sprint)
CREATE POLICY "Users can view own sprint items" ON public.sprint_items FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.sprints WHERE sprints.id = sprint_items.sprint_id AND sprints.user_id = auth.uid())
);
CREATE POLICY "Users can create own sprint items" ON public.sprint_items FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.sprints WHERE sprints.id = sprint_items.sprint_id AND sprints.user_id = auth.uid())
);
CREATE POLICY "Users can delete own sprint items" ON public.sprint_items FOR DELETE USING (
  EXISTS (SELECT 1 FROM public.sprints WHERE sprints.id = sprint_items.sprint_id AND sprints.user_id = auth.uid())
);
