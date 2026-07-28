-- 1) Helper: acesso a uma tarefa
CREATE OR REPLACE FUNCTION public.can_access_roadmap_item(_item_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.roadmap_items ri
    WHERE ri.id = _item_id
      AND (
        (ri.project_id IS NULL AND ri.user_id = _user_id)
        OR (ri.project_id IS NOT NULL AND public.is_project_member(ri.project_id, _user_id))
      )
  ) OR public.has_role(_user_id, 'admin');
$$;

REVOKE ALL ON FUNCTION public.can_access_roadmap_item(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_roadmap_item(uuid, uuid) TO authenticated, service_role;

-- 2) roadmap_item_activity: restringir por participação
DROP POLICY IF EXISTS "Authenticated can view activity" ON public.roadmap_item_activity;
DROP POLICY IF EXISTS "Authenticated can insert activity" ON public.roadmap_item_activity;

CREATE POLICY "Members can view activity"
ON public.roadmap_item_activity
FOR SELECT TO authenticated
USING (public.can_access_roadmap_item(roadmap_item_id, auth.uid()));

CREATE POLICY "Members can insert activity"
ON public.roadmap_item_activity
FOR INSERT TO authenticated
WITH CHECK (
  public.can_access_roadmap_item(roadmap_item_id, auth.uid())
  AND (user_id IS NULL OR user_id = auth.uid())
);

-- 3) Storage: task-attachments restrito a membros (pasta = id da tarefa)
DROP POLICY IF EXISTS "Authenticated can view task attachments" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated can upload task attachments" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated can update task attachments" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated can delete task attachments" ON storage.objects;

CREATE POLICY "Members can view task attachment files"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'task-attachments'
  AND public.can_access_roadmap_item(((storage.foldername(name))[1])::uuid, auth.uid())
);

CREATE POLICY "Members can upload task attachment files"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'task-attachments'
  AND owner = auth.uid()
  AND public.can_access_roadmap_item(((storage.foldername(name))[1])::uuid, auth.uid())
);

CREATE POLICY "Members can update task attachment files"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'task-attachments'
  AND public.can_access_roadmap_item(((storage.foldername(name))[1])::uuid, auth.uid())
)
WITH CHECK (
  bucket_id = 'task-attachments'
  AND public.can_access_roadmap_item(((storage.foldername(name))[1])::uuid, auth.uid())
);

CREATE POLICY "Members can delete task attachment files"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'task-attachments'
  AND public.can_access_roadmap_item(((storage.foldername(name))[1])::uuid, auth.uid())
);

-- 4) Revogar execução pública de funções internas / triggers
REVOKE ALL ON FUNCTION public.email_queue_dispatch() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.email_queue_wake() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_roadmap_item_status_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_roadmap_item() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_queue_dispatch() TO service_role;
GRANT EXECUTE ON FUNCTION public.enqueue_email(text, jsonb) TO service_role;

-- 5) Índices de performance
CREATE INDEX IF NOT EXISTS idx_project_members_user_id ON public.project_members (user_id);
CREATE INDEX IF NOT EXISTS idx_project_members_project_user ON public.project_members (project_id, user_id);
CREATE INDEX IF NOT EXISTS idx_roadmap_items_project_sprint ON public.roadmap_items (project_id, sprint_id);
CREATE INDEX IF NOT EXISTS idx_roadmap_items_user_id ON public.roadmap_items (user_id);
CREATE INDEX IF NOT EXISTS idx_sprints_project_status ON public.sprints (project_id, status);
CREATE INDEX IF NOT EXISTS idx_task_comments_item_created ON public.task_comments (roadmap_item_id, created_at);
CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles (user_id);