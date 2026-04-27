DROP POLICY IF EXISTS "Users can insert projects" ON public.projects;
DROP POLICY IF EXISTS "Users can create projects" ON public.projects;
DROP POLICY IF EXISTS "Users can view their projects" ON public.projects;
DROP POLICY IF EXISTS "Users can update their projects" ON public.projects;
DROP POLICY IF EXISTS "Users can delete their projects" ON public.projects;
DROP POLICY IF EXISTS "Project members can read projects" ON public.projects;
DROP POLICY IF EXISTS "Project members can view projects" ON public.projects;
DROP POLICY IF EXISTS "Project members can update projects" ON public.projects;
DROP POLICY IF EXISTS "Project members can delete projects" ON public.projects;
DROP POLICY IF EXISTS "Members can view projects" ON public.projects;
DROP POLICY IF EXISTS "Users can create own projects" ON public.projects;
DROP POLICY IF EXISTS "Members can update projects" ON public.projects;
DROP POLICY IF EXISTS "Members can delete projects" ON public.projects;
DROP POLICY IF EXISTS "Permitir INSERT ao criador" ON public.projects;
DROP POLICY IF EXISTS "Permitir SELECT aos membros" ON public.projects;
DROP POLICY IF EXISTS "Permitir UPDATE aos membros" ON public.projects;
DROP POLICY IF EXISTS "Permitir DELETE apenas ao dono" ON public.projects;

CREATE POLICY "Permitir INSERT ao criador"
ON public.projects FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Permitir SELECT aos membros"
ON public.projects FOR SELECT
TO authenticated
USING (
  auth.uid() = user_id OR
  EXISTS (
    SELECT 1
    FROM public.project_members
    WHERE project_members.project_id = projects.id
      AND project_members.user_id = auth.uid()
  )
);

CREATE POLICY "Permitir UPDATE aos membros"
ON public.projects FOR UPDATE
TO authenticated
USING (
  auth.uid() = user_id OR
  EXISTS (
    SELECT 1
    FROM public.project_members
    WHERE project_members.project_id = projects.id
      AND project_members.user_id = auth.uid()
  )
);

CREATE POLICY "Permitir DELETE apenas ao dono"
ON public.projects FOR DELETE
TO authenticated
USING (auth.uid() = user_id);