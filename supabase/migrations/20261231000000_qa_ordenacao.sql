-- Quadro do Teste: dificuldade e prazo de cada atividade, para o QA escolher a ordem da lista.
--
-- Só recria list_qa_tasks() (cópia de 20261227000000_qa_teste.sql) devolvendo também
-- difficulty_level e due_date. Não altera nenhum dado.
-- Sem esta migration o quadro continua funcionando, só sem ordenar por dificuldade e prazo.
-- Pode rodar mais de uma vez.
-- Rollback em supabase/rollbacks/20261231000000_qa_ordenacao_rollback.sql.

BEGIN;

CREATE OR REPLACE FUNCTION public.list_qa_tasks()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
  admin boolean;
  qa boolean;
BEGIN
  IF me IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;
  admin := public.has_role(me, 'admin');
  qa := public.is_qa(me);

  RETURN coalesce((
    SELECT jsonb_agg((row_to_json(b)::jsonb - 'sort_group' - 'sort_at' - 'project_owner_id')
                     ORDER BY b.sort_group, b.sort_at)
      FROM (
        SELECT x.*,
               (admin OR qa OR x.project_owner_id = me
                 OR (x.project_id IS NOT NULL AND public.is_project_member(x.project_id, me))) AS can_open,
               (admin OR qa) AS can_act
          FROM (
            SELECT t.id, t.task_number, pr.task_prefix,
                   CASE WHEN pr.task_prefix IS NOT NULL AND t.task_number IS NOT NULL
                        THEN pr.task_prefix || '-' || t.task_number END AS code,
                   t.title, t.status, t.kind, t.priority, t.difficulty_level, t.due_date, t.task_type,
                   t.project_id, pr.name AS project_name, pr.user_id AS project_owner_id,
                   t.assignee_id,
                   coalesce(nullif(btrim(pa.display_name), ''), nullif(split_part(pa.email, '@', 1), '')) AS assignee_name,
                   pa.avatar_url AS assignee_avatar_url,
                   t.user_id,
                   coalesce(nullif(btrim(pu.display_name), ''), nullif(split_part(pu.email, '@', 1), '')) AS creator_name,
                   t.qa_state,
                   CASE WHEN t.status = 'testing' THEN coalesce(t.qa_state, 'waiting')
                        WHEN t.status = 'done' THEN 'approved'
                        ELSE 'rejected' END AS qa_column,
                   t.qa_entered_at, t.qa_started_at, t.qa_tester_id,
                   coalesce(nullif(btrim(pt.display_name), ''), nullif(split_part(pt.email, '@', 1), '')) AS qa_tester_name,
                   t.qa_reject_count, t.qa_last_reject_reason, t.qa_last_rejected_at,
                   t.qa_last_rejected_by,
                   coalesce(nullif(btrim(prj.display_name), ''), nullif(split_part(prj.email, '@', 1), '')) AS qa_last_rejected_by_name,
                   t.qa_approved_at, t.qa_approved_by,
                   coalesce(nullif(btrim(pap.display_name), ''), nullif(split_part(pap.email, '@', 1), '')) AS qa_approved_by_name,
                   t.actual_minutes, t.estimated_minutes, t.sprint_id, s.title AS sprint_title,
                   t.created_at, t.status_changed_at, t.completed_at,
                   CASE WHEN admin OR qa OR pr.user_id = me
                             OR (t.project_id IS NOT NULL AND public.is_project_member(t.project_id, me))
                        THEN t.description END AS description,
                   CASE WHEN t.status = 'testing' THEN 0 WHEN t.status = 'done' THEN 2 ELSE 1 END AS sort_group,
                   CASE WHEN t.status = 'testing' THEN extract(epoch FROM coalesce(t.qa_entered_at, t.status_changed_at))
                        WHEN t.status = 'done' THEN -extract(epoch FROM t.qa_approved_at)
                        ELSE -extract(epoch FROM t.qa_last_rejected_at) END AS sort_at
              FROM public.roadmap_items t
              LEFT JOIN public.projects pr ON pr.id = t.project_id
              LEFT JOIN public.profiles pa ON pa.id = t.assignee_id
              LEFT JOIN public.profiles pu ON pu.id = t.user_id
              LEFT JOIN public.profiles pt ON pt.id = t.qa_tester_id
              LEFT JOIN public.profiles prj ON prj.id = t.qa_last_rejected_by
              LEFT JOIN public.profiles pap ON pap.id = t.qa_approved_by
              LEFT JOIN public.sprints s ON s.id = t.sprint_id
             WHERE t.status = 'testing'
                OR (t.status = 'done' AND t.qa_approved_at >= now() - interval '30 days')
                OR (t.status NOT IN ('testing', 'done') AND t.qa_last_rejected_at >= now() - interval '30 days')
             ORDER BY t.status_changed_at DESC
             LIMIT 1000
          ) x
      ) b
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.list_qa_tasks() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_qa_tasks() TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
