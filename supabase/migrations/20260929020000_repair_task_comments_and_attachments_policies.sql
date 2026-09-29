-- As políticas de task_comments, task_attachments e das operações restantes
-- de storage.objects (SELECT/UPDATE/DELETE) nunca foram aplicadas nesta
-- base — RLS está habilitado nas tabelas mas sem nenhuma política, o que
-- bloqueia toda leitura/escrita. Reaplica exatamente o que já estava
-- definido nas migrations 20260724152508 e 20260728163702.

-- ============ task_comments ============
DROP POLICY IF EXISTS "Members can view task comments" ON public.task_comments;
CREATE POLICY "Members can view task comments"
ON public.task_comments FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.roadmap_items ri
    WHERE ri.id = task_comments.roadmap_item_id
      AND (
        (ri.project_id IS NULL AND ri.user_id = auth.uid())
        OR (ri.project_id IS NOT NULL AND public.is_project_member(ri.project_id, auth.uid()))
      )
  )
);

DROP POLICY IF EXISTS "Members can create task comments" ON public.task_comments;
CREATE POLICY "Members can create task comments"
ON public.task_comments FOR INSERT TO authenticated
WITH CHECK (
  author_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.roadmap_items ri
    WHERE ri.id = task_comments.roadmap_item_id
      AND (
        (ri.project_id IS NULL AND ri.user_id = auth.uid())
        OR (ri.project_id IS NOT NULL AND public.is_project_member(ri.project_id, auth.uid()))
      )
  )
);

DROP POLICY IF EXISTS "Authors can update own comments" ON public.task_comments;
CREATE POLICY "Authors can update own comments"
ON public.task_comments FOR UPDATE TO authenticated
USING (author_id = auth.uid())
WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS "Authors or admins can delete comments" ON public.task_comments;
CREATE POLICY "Authors or admins can delete comments"
ON public.task_comments FOR DELETE TO authenticated
USING (author_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "Admins full access task_comments" ON public.task_comments;
CREATE POLICY "Admins full access task_comments"
ON public.task_comments FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- ============ task_attachments ============
DROP POLICY IF EXISTS "Members can view task attachments" ON public.task_attachments;
CREATE POLICY "Members can view task attachments"
ON public.task_attachments FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.roadmap_items ri
    WHERE ri.id = task_attachments.roadmap_item_id
      AND (
        (ri.project_id IS NULL AND ri.user_id = auth.uid())
        OR (ri.project_id IS NOT NULL AND public.is_project_member(ri.project_id, auth.uid()))
      )
  )
);

DROP POLICY IF EXISTS "Members can create task attachments" ON public.task_attachments;
CREATE POLICY "Members can create task attachments"
ON public.task_attachments FOR INSERT TO authenticated
WITH CHECK (
  uploaded_by = auth.uid() AND EXISTS (
    SELECT 1 FROM public.roadmap_items ri
    WHERE ri.id = task_attachments.roadmap_item_id
      AND (
        (ri.project_id IS NULL AND ri.user_id = auth.uid())
        OR (ri.project_id IS NOT NULL AND public.is_project_member(ri.project_id, auth.uid()))
      )
  )
);

DROP POLICY IF EXISTS "Uploaders or admins can delete attachments" ON public.task_attachments;
CREATE POLICY "Uploaders or admins can delete attachments"
ON public.task_attachments FOR DELETE TO authenticated
USING (uploaded_by = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "Admins full access task_attachments" ON public.task_attachments;
CREATE POLICY "Admins full access task_attachments"
ON public.task_attachments FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- ============ storage.objects (task-attachments) — SELECT/UPDATE/DELETE ============
-- INSERT já foi corrigida separadamente (owner -> owner_id).
DROP POLICY IF EXISTS "Members can view task attachment files" ON storage.objects;
CREATE POLICY "Members can view task attachment files"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'task-attachments'
  AND public.can_access_roadmap_item(((storage.foldername(name))[1])::uuid, auth.uid())
);

DROP POLICY IF EXISTS "Members can update task attachment files" ON storage.objects;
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

DROP POLICY IF EXISTS "Members can delete task attachment files" ON storage.objects;
CREATE POLICY "Members can delete task attachment files"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'task-attachments'
  AND public.can_access_roadmap_item(((storage.foldername(name))[1])::uuid, auth.uid())
);
