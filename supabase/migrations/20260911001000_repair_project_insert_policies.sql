-- Restore insert policies when the remote database has an older RLS definition.
-- These policies keep project membership and task creation restricted to project members.

DROP POLICY IF EXISTS "Users can create own roadmap items" ON public.roadmap_items;
DROP POLICY IF EXISTS "Members can create roadmap items" ON public.roadmap_items;
CREATE POLICY "Members can create roadmap items"
ON public.roadmap_items FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND (
    project_id IS NULL
    OR public.is_project_member(project_id, auth.uid())
  )
);

DROP POLICY IF EXISTS "Project owners can add members" ON public.project_members;
CREATE POLICY "Project owners can add members"
ON public.project_members FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.projects
    WHERE projects.id = project_members.project_id
      AND projects.user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Users can delete own roadmap items" ON public.roadmap_items;
DROP POLICY IF EXISTS "Members can delete roadmap items" ON public.roadmap_items;
CREATE POLICY "Members can delete roadmap items"
ON public.roadmap_items FOR DELETE
TO authenticated
USING (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
);

DROP POLICY IF EXISTS "Users can update own roadmap items" ON public.roadmap_items;
DROP POLICY IF EXISTS "Members can update roadmap items" ON public.roadmap_items;
CREATE POLICY "Members can update roadmap items"
ON public.roadmap_items FOR UPDATE
TO authenticated
USING (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
)
WITH CHECK (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
);
