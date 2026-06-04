
-- Grant admin role to lucassivini01@gmail.com
INSERT INTO public.user_roles (user_id, role)
VALUES ('12c449e2-2eae-4568-b4c6-9349deddcd61', 'admin')
ON CONFLICT (user_id, role) DO NOTHING;

-- Allow admins full access on projects
DROP POLICY IF EXISTS "Admins full access projects" ON public.projects;
CREATE POLICY "Admins full access projects" ON public.projects
FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Allow admins full access on project_members
DROP POLICY IF EXISTS "Admins full access project_members" ON public.project_members;
CREATE POLICY "Admins full access project_members" ON public.project_members
FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Allow admins full access on roadmap_items
DROP POLICY IF EXISTS "Admins full access roadmap_items" ON public.roadmap_items;
CREATE POLICY "Admins full access roadmap_items" ON public.roadmap_items
FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Allow admins full access on sprints
DROP POLICY IF EXISTS "Admins full access sprints" ON public.sprints;
CREATE POLICY "Admins full access sprints" ON public.sprints
FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Allow admins full access on sprint_items
DROP POLICY IF EXISTS "Admins full access sprint_items" ON public.sprint_items;
CREATE POLICY "Admins full access sprint_items" ON public.sprint_items
FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Allow admins to view all profiles
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
CREATE POLICY "Admins can view all profiles" ON public.profiles
FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));
