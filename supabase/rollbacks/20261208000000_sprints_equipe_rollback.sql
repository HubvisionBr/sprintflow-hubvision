-- Desfaz a migration 20261208000000_sprints_equipe.sql (volta à sprint de um projeto só).
-- Fica fora de supabase/migrations de propósito: a CLI nunca roda isto sozinha.
--
-- ATENÇÃO: sprints com vários projetos voltam a pertencer só ao projeto principal
-- (sprints.project_id). Tarefas dos outros projetos continuam ligadas a elas, mas quem não
-- é membro do projeto principal deixa de ver a sprint. Rode só junto com a volta do app.
--
-- Depois deste rollback, rode de novo:
--   - as seções 3 e 4 de 20261207000000_movimentacoes.sql (guard_sprint_move,
--     move_task_to_sprint e complete_sprint da Fase 1);
--   - a função portfolio_projects de 20260928000000_project_type_log_mode.sql.

BEGIN;

DROP TRIGGER IF EXISTS sprints_add_main_project_trg ON public.sprints;
DROP FUNCTION IF EXISTS public.add_sprint_main_project();
DROP FUNCTION IF EXISTS public.create_team_sprint(text, text, date, date, uuid[]);
DROP FUNCTION IF EXISTS public.set_sprint_projects(uuid, uuid[], text);
DROP FUNCTION IF EXISTS public.delete_sprint(uuid, text);

DROP POLICY IF EXISTS "Members can view sprints" ON public.sprints;
CREATE POLICY "Members can view sprints" ON public.sprints FOR SELECT TO authenticated
USING (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
);
DROP POLICY IF EXISTS "Members can update sprints" ON public.sprints;
CREATE POLICY "Members can update sprints" ON public.sprints FOR UPDATE TO authenticated
USING (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
)
WITH CHECK (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
);
DROP POLICY IF EXISTS "Members can delete sprints" ON public.sprints;
CREATE POLICY "Members can delete sprints" ON public.sprints FOR DELETE TO authenticated
USING (
  (project_id IS NULL AND auth.uid() = user_id)
  OR (project_id IS NOT NULL AND public.is_project_member(project_id, auth.uid()))
);

COMMIT;

-- Opcional (DESTRUTIVO): apagar a tabela de projetos da sprint.
-- DROP TABLE IF EXISTS public.sprint_projects;
-- DROP FUNCTION IF EXISTS public.can_access_sprint(uuid, uuid);
-- DROP FUNCTION IF EXISTS public.assert_project_manageable(uuid);
-- NOTIFY pgrst, 'reload schema';
