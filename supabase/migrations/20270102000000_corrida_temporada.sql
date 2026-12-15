-- Corrida da temporada (Hall da Fama).
-- Só recria hall_of_fame_data, que apenas lê: não altera nenhum dado nem tabela.
-- O que muda em relação a 20261227000000_qa_teste.sql:
--   * o mês da entrega passa a ser o da conclusão (completed_at), não o da última edição;
--   * cada tarefa traz prazo, dificuldade, tipo e o resultado do teste, para contar os pontos;
--   * "tests": quem testou o quê (aprovando ou reprovando), para o QA também pontuar.
-- Rollback: supabase/rollbacks/20270102000000_corrida_temporada_rollback.sql
BEGIN;

CREATE OR REPLACE FUNCTION public.hall_of_fame_data(_since timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Não autorizado.' USING ERRCODE = '42501';
  END IF;

  WITH t AS (
    SELECT r.id, r.title, r.status, r.priority, r.difficulty_level, r.task_type, r.kind,
           r.assignee_id, r.user_id, r.actual_hours, r.actual_minutes, r.depends_on_task_id,
           r.created_at, r.updated_at,
           coalesce(r.completed_at, r.updated_at) AS completed_at,
           -- Prazo da própria tarefa; sem ele, o último dia da sprint.
           coalesce((r.due_date AT TIME ZONE 'America/Sao_Paulo')::date, s.end_date) AS deadline,
           r.qa_reject_count, r.qa_approved_at, r.qa_approved_by
    FROM public.roadmap_items r
    LEFT JOIN public.sprints s ON s.id = r.sprint_id
    WHERE r.status = 'done' AND coalesce(r.completed_at, r.updated_at) >= _since
  ),
  c AS (
    SELECT a.roadmap_item_id,
           CASE WHEN a.from_value = 'testing'
                     AND t.qa_approved_by IS NOT NULL
                     AND a.user_id = t.qa_approved_by
                THEN coalesce(t.assignee_id, t.user_id)
                ELSE a.user_id END AS user_id,
           a.created_at
    FROM public.roadmap_item_activity a
    JOIN t ON t.id = a.roadmap_item_id
    WHERE a.action = 'status_change' AND a.to_value = 'done'
  ),
  -- Um teste por pessoa e atividade. Testar a própria atividade não conta.
  q AS (
    SELECT DISTINCT ON (a.roadmap_item_id, a.user_id)
           a.roadmap_item_id, r.title, a.user_id, a.created_at
    FROM public.roadmap_item_activity a
    JOIN public.roadmap_items r ON r.id = a.roadmap_item_id
    JOIN public.profiles p ON p.id = a.user_id
    WHERE a.action = 'status_change'
      AND a.from_value = 'testing'
      AND a.to_value IN ('done', 'in_progress')
      AND a.created_at >= _since
      AND (p.is_qa OR a.user_id = r.qa_approved_by OR a.user_id = r.qa_last_rejected_by)
      AND a.user_id <> coalesce(r.assignee_id, r.user_id)
    ORDER BY a.roadmap_item_id, a.user_id, a.created_at
  ),
  ids AS (
    SELECT assignee_id AS id FROM t WHERE assignee_id IS NOT NULL
    UNION SELECT user_id FROM t
    UNION SELECT user_id FROM c WHERE user_id IS NOT NULL
    UNION SELECT user_id FROM q
  )
  SELECT jsonb_build_object(
    'tasks', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM t), '[]'::jsonb),
    'completions', COALESCE((SELECT jsonb_agg(to_jsonb(c)) FROM c), '[]'::jsonb),
    'tests', COALESCE((SELECT jsonb_agg(to_jsonb(q)) FROM q), '[]'::jsonb),
    'people', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'email', p.email, 'display_name', p.display_name, 'avatar_url', p.avatar_url
      ))
      FROM public.profiles p
      WHERE p.id IN (SELECT id FROM ids)
    ), '[]'::jsonb)
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.hall_of_fame_data(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hall_of_fame_data(timestamptz) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
