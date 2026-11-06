-- Hall da Fama para a equipe toda.
--
-- Até aqui o Hall era calculado no navegador com as tarefas que cada pessoa enxerga pelo RLS:
-- admin via tudo, mas quem não é admin só via os projetos de que participa, e o ranking
-- saía diferente para cada um. Esta função entrega, para qualquer usuário logado, só o que o
-- Hall precisa: as tarefas concluídas desde `_since`, os momentos em que chegaram em
-- "Concluído" e o nome/foto de quem aparece. Não abre o acesso às tabelas em si.
--
-- Pode rodar mais de uma vez.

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
    SELECT id, title, status, priority, difficulty_level, task_type, assignee_id, user_id,
           actual_hours, depends_on_task_id, created_at, updated_at
    FROM public.roadmap_items
    WHERE status = 'done' AND updated_at >= _since
  ),
  c AS (
    SELECT a.roadmap_item_id, a.user_id, a.created_at
    FROM public.roadmap_item_activity a
    JOIN t ON t.id = a.roadmap_item_id
    WHERE a.action = 'status_change' AND a.to_value = 'done'
  ),
  ids AS (
    SELECT assignee_id AS id FROM t WHERE assignee_id IS NOT NULL
    UNION SELECT user_id FROM t
    UNION SELECT user_id FROM c WHERE user_id IS NOT NULL
  )
  SELECT jsonb_build_object(
    'tasks', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM t), '[]'::jsonb),
    'completions', COALESCE((SELECT jsonb_agg(to_jsonb(c)) FROM c), '[]'::jsonb),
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
