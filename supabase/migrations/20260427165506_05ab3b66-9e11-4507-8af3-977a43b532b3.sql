-- 1. Create project_members table
CREATE TABLE public.project_members (
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;

-- 2. Security definer function to check membership (avoid RLS recursion)
CREATE OR REPLACE FUNCTION public.is_project_member(_project_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.project_members
    WHERE project_id = _project_id AND user_id = _user_id
  )
$$;

-- 3. RLS policies for project_members
CREATE POLICY "Members can view project membership"
ON public.project_members FOR SELECT
TO authenticated
USING (public.is_project_member(project_id, auth.uid()));

CREATE POLICY "Project owners can add members"
ON public.project_members FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (SELECT 1 FROM public.projects WHERE id = project_id AND user_id = auth.uid())
);

CREATE POLICY "Project owners can remove members"
ON public.project_members FOR DELETE
TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.projects WHERE id = project_id AND user_id = auth.uid())
);

-- 4. Backfill existing projects: owner becomes member
INSERT INTO public.project_members (project_id, user_id)
SELECT id, user_id FROM public.projects
ON CONFLICT DO NOTHING;

-- 5. Trigger: auto-add owner as member on project creation
CREATE OR REPLACE FUNCTION public.add_owner_as_member()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.project_members (project_id, user_id)
  VALUES (NEW.id, NEW.user_id)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER projects_add_owner_member
AFTER INSERT ON public.projects
FOR EACH ROW EXECUTE FUNCTION public.add_owner_as_member();

-- 6. Update RLS on projects
DROP POLICY IF EXISTS "Users can view own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can update own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can delete own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can create own projects" ON public.projects;

CREATE POLICY "Members can view projects"
ON public.projects FOR SELECT
TO authenticated
USING (public.is_project_member(id, auth.uid()));

CREATE POLICY "Users can create own projects"
ON public.projects FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Members can update projects"
ON public.projects FOR UPDATE
TO authenticated
USING (public.is_project_member(id, auth.uid()))
WITH CHECK (public.is_project_member(id, auth.uid()));

CREATE POLICY "Members can delete projects"
ON public.projects FOR DELETE
TO authenticated
USING (public.is_project_member(id, auth.uid()));

-- 7. Update RLS on sprints
DROP POLICY IF EXISTS "Authenticated users can view all sprints" ON public.sprints;
DROP POLICY IF EXISTS "Users can create own sprints" ON public.sprints;
DROP POLICY IF EXISTS "Users can update own sprints" ON public.sprints;
DROP POLICY IF EXISTS "Users can delete own sprints" ON public.sprints;

CREATE POLICY "Members can view sprints"
ON public.sprints FOR SELECT
TO authenticated
USING (project_id IS NULL OR public.is_project_member(project_id, auth.uid()));

CREATE POLICY "Members can create sprints"
ON public.sprints FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id AND (project_id IS NULL OR public.is_project_member(project_id, auth.uid())));

CREATE POLICY "Members can update sprints"
ON public.sprints FOR UPDATE
TO authenticated
USING (project_id IS NULL OR public.is_project_member(project_id, auth.uid()))
WITH CHECK (project_id IS NULL OR public.is_project_member(project_id, auth.uid()));

CREATE POLICY "Members can delete sprints"
ON public.sprints FOR DELETE
TO authenticated
USING (project_id IS NULL OR public.is_project_member(project_id, auth.uid()));

-- 8. Update RLS on roadmap_items
DROP POLICY IF EXISTS "Authenticated users can view all roadmap items" ON public.roadmap_items;
DROP POLICY IF EXISTS "Users can create own roadmap items" ON public.roadmap_items;
DROP POLICY IF EXISTS "Users can update own roadmap items" ON public.roadmap_items;
DROP POLICY IF EXISTS "Users can delete own roadmap items" ON public.roadmap_items;

CREATE POLICY "Members can view roadmap items"
ON public.roadmap_items FOR SELECT
TO authenticated
USING (project_id IS NULL OR public.is_project_member(project_id, auth.uid()));

CREATE POLICY "Members can create roadmap items"
ON public.roadmap_items FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id AND (project_id IS NULL OR public.is_project_member(project_id, auth.uid())));

CREATE POLICY "Members can update roadmap items"
ON public.roadmap_items FOR UPDATE
TO authenticated
USING (project_id IS NULL OR public.is_project_member(project_id, auth.uid()))
WITH CHECK (project_id IS NULL OR public.is_project_member(project_id, auth.uid()));

CREATE POLICY "Members can delete roadmap items"
ON public.roadmap_items FOR DELETE
TO authenticated
USING (project_id IS NULL OR public.is_project_member(project_id, auth.uid()));

-- 9. Update sprint_items policies to use membership
DROP POLICY IF EXISTS "Authenticated users can view all sprint items" ON public.sprint_items;
DROP POLICY IF EXISTS "Users can create own sprint items" ON public.sprint_items;
DROP POLICY IF EXISTS "Users can delete own sprint items" ON public.sprint_items;

CREATE POLICY "Members can view sprint items"
ON public.sprint_items FOR SELECT
TO authenticated
USING (EXISTS (SELECT 1 FROM public.sprints s WHERE s.id = sprint_items.sprint_id AND (s.project_id IS NULL OR public.is_project_member(s.project_id, auth.uid()))));

CREATE POLICY "Members can create sprint items"
ON public.sprint_items FOR INSERT
TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.sprints s WHERE s.id = sprint_items.sprint_id AND (s.project_id IS NULL OR public.is_project_member(s.project_id, auth.uid()))));

CREATE POLICY "Members can delete sprint items"
ON public.sprint_items FOR DELETE
TO authenticated
USING (EXISTS (SELECT 1 FROM public.sprints s WHERE s.id = sprint_items.sprint_id AND (s.project_id IS NULL OR public.is_project_member(s.project_id, auth.uid()))));