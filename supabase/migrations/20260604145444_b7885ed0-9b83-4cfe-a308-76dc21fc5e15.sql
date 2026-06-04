
-- Helper: do two users share at least one project?
CREATE OR REPLACE FUNCTION public.users_share_project(_a uuid, _b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.project_members p1
    JOIN public.project_members p2 ON p1.project_id = p2.project_id
    WHERE p1.user_id = _a AND p2.user_id = _b
  );
$$;
REVOKE EXECUTE ON FUNCTION public.users_share_project(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.users_share_project(uuid, uuid) TO authenticated, service_role;

-- Tighten profiles SELECT policy
DROP POLICY IF EXISTS "Authenticated users can view all profiles" ON public.profiles;

CREATE POLICY "Users can view shared profiles"
ON public.profiles FOR SELECT TO authenticated
USING (
  id = auth.uid()
  OR public.users_share_project(auth.uid(), id)
);

-- Search RPC for the invite picker (requires a query of length >= 2)
CREATE OR REPLACE FUNCTION public.search_profiles(_search text)
RETURNS TABLE(id uuid, email text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.email
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND char_length(coalesce(_search, '')) >= 2
    AND p.email ILIKE '%' || _search || '%'
    AND p.id <> auth.uid()
  ORDER BY p.email
  LIMIT 20;
$$;
REVOKE EXECUTE ON FUNCTION public.search_profiles(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_profiles(text) TO authenticated;
