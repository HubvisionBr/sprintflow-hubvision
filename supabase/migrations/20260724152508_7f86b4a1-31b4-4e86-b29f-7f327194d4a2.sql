-- ============ task_comments ============
CREATE TABLE public.task_comments (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  roadmap_item_id UUID NOT NULL REFERENCES public.roadmap_items(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_comments TO authenticated;
GRANT ALL ON public.task_comments TO service_role;

ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;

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

CREATE POLICY "Authors can update own comments"
ON public.task_comments FOR UPDATE TO authenticated
USING (author_id = auth.uid())
WITH CHECK (author_id = auth.uid());

CREATE POLICY "Authors or admins can delete comments"
ON public.task_comments FOR DELETE TO authenticated
USING (author_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins full access task_comments"
ON public.task_comments FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER trg_task_comments_updated_at
BEFORE UPDATE ON public.task_comments
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_task_comments_item ON public.task_comments(roadmap_item_id, created_at DESC);

-- ============ task_attachments ============
CREATE TABLE public.task_attachments (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  roadmap_item_id UUID NOT NULL REFERENCES public.roadmap_items(id) ON DELETE CASCADE,
  uploaded_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  file_name TEXT,
  mime_type TEXT,
  size_bytes BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_attachments TO authenticated;
GRANT ALL ON public.task_attachments TO service_role;

ALTER TABLE public.task_attachments ENABLE ROW LEVEL SECURITY;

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

CREATE POLICY "Uploaders or admins can delete attachments"
ON public.task_attachments FOR DELETE TO authenticated
USING (uploaded_by = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins full access task_attachments"
ON public.task_attachments FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE INDEX idx_task_attachments_item ON public.task_attachments(roadmap_item_id, created_at DESC);