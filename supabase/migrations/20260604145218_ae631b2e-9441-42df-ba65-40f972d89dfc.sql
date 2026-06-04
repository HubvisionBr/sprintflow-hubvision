
-- 1. Sprints: replace project_id IS NULL bypass with ownership check
DROP POLICY IF EXISTS "Members can view sprints" ON public.sprints;
DROP POLICY IF EXISTS "Members can create sprints" ON public.sprints;
DROP POLICY IF EXISTS "Members can update sprints" ON public.sprints;
DROP POLICY IF EXISTS "Members can delete sprints" ON public.sprints;

CREATE POLICY "Members can view sprints" ON public.sprints FOR SELECT TO authenticated
USING (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
);
CREATE POLICY "Members can create sprints" ON public.sprints FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND (project_id IS NULL OR public.is_project_member(project_id, auth.uid()))
);
CREATE POLICY "Members can update sprints" ON public.sprints FOR UPDATE TO authenticated
USING (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
)
WITH CHECK (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
);
CREATE POLICY "Members can delete sprints" ON public.sprints FOR DELETE TO authenticated
USING (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
);

-- 2. Roadmap items: same fix
DROP POLICY IF EXISTS "Members can view roadmap items" ON public.roadmap_items;
DROP POLICY IF EXISTS "Members can create roadmap items" ON public.roadmap_items;
DROP POLICY IF EXISTS "Members can update roadmap items" ON public.roadmap_items;
DROP POLICY IF EXISTS "Members can delete roadmap items" ON public.roadmap_items;

CREATE POLICY "Members can view roadmap items" ON public.roadmap_items FOR SELECT TO authenticated
USING (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
);
CREATE POLICY "Members can create roadmap items" ON public.roadmap_items FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND (project_id IS NULL OR public.is_project_member(project_id, auth.uid()))
);
CREATE POLICY "Members can update roadmap items" ON public.roadmap_items FOR UPDATE TO authenticated
USING (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
)
WITH CHECK (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
);
CREATE POLICY "Members can delete roadmap items" ON public.roadmap_items FOR DELETE TO authenticated
USING (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
);

-- 3. Allow users to read their own role
CREATE POLICY "Users can view own role" ON public.user_roles FOR SELECT TO authenticated
USING (user_id = auth.uid());

-- 4. Pin search_path on email helper SECURITY DEFINER functions
ALTER FUNCTION public.enqueue_email(text, jsonb) SET search_path = public;
ALTER FUNCTION public.move_to_dlq(text, text, bigint, jsonb) SET search_path = public;
ALTER FUNCTION public.read_email_batch(text, integer, integer) SET search_path = public;
ALTER FUNCTION public.delete_email(text, bigint) SET search_path = public;

-- 5. Revoke EXECUTE from anon and authenticated on internal SECURITY DEFINER functions
-- (these should only be called by service_role / triggers / RLS — not directly via API)
REVOKE EXECUTE ON FUNCTION public.enqueue_email(text, jsonb) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.move_to_dlq(text, text, bigint, jsonb) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.read_email_batch(text, integer, integer) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.delete_email(text, bigint) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.add_owner_as_member() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_project_member(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM anon;
