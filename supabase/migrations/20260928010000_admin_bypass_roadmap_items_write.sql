-- Admins podem criar/editar/excluir tarefas em qualquer projeto, mesmo sem
-- serem membros — igual já acontecia na política de leitura. Sem isso, um
-- admin não conseguia registrar nada num projeto do qual não fazia parte
-- (ex: usar o modo "diário de atividades" de um projeto de outra equipe).

DROP POLICY IF EXISTS "Members can create roadmap items" ON public.roadmap_items;
CREATE POLICY "Members can create roadmap items"
ON public.roadmap_items FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND (
    project_id IS NULL
    OR public.is_project_member(project_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin')
  )
);

DROP POLICY IF EXISTS "Members can update roadmap items" ON public.roadmap_items;
CREATE POLICY "Members can update roadmap items"
ON public.roadmap_items FOR UPDATE
TO authenticated
USING (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
  OR public.has_role(auth.uid(), 'admin')
)
WITH CHECK (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
  OR public.has_role(auth.uid(), 'admin')
);

DROP POLICY IF EXISTS "Members can delete roadmap items" ON public.roadmap_items;
CREATE POLICY "Members can delete roadmap items"
ON public.roadmap_items FOR DELETE
TO authenticated
USING (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
  OR public.has_role(auth.uid(), 'admin')
);
