-- Relógio ao vivo: o tempo de cada atividade em Fazendo, de qualquer projeto, planejada ou não.
--   live_clocks(false): as da própria pessoa.
--   live_clocks(true): as de todos, só para o gestor (manager_access) e os Admins; para os
--   demais continua devolvendo só as próprias.
--   minutes: tudo o que o relógio já contou na atividade, dentro do expediente, mais o que está
--   contando agora. Não inclui minutos digitados.
-- Só leitura: não muda tabela nem dado. Depende de 20270109000000_relogio.sql.
-- Pode rodar antes do site e mais de uma vez.
-- Rollback: supabase/rollbacks/20270112000000_relogio_ao_vivo_rollback.sql
BEGIN;

CREATE OR REPLACE FUNCTION public.live_clocks(_everyone boolean DEFAULT false)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH viewer AS (
    SELECT auth.uid() AS id,
           coalesce(_everyone, false)
             AND (my_manager_access() IS NOT NULL OR coalesce(has_role(auth.uid(), 'admin'), false)) AS sees_all
  ), doing AS (
    SELECT r.*, coalesce(r.clock_user_id, r.assignee_id, r.user_id) AS person_id,
           p.name AS project_name, p.task_prefix
      FROM roadmap_items r LEFT JOIN projects p ON p.id = r.project_id
     WHERE r.status = 'in_progress' AND coalesce(p.status, 'active') = 'active'
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', d.id, 'title', d.title, 'task_number', d.task_number, 'task_prefix', d.task_prefix,
           'project_id', d.project_id, 'project_name', coalesce(d.project_name, 'Sem projeto'),
           'plan_origin', d.plan_origin,
           'user_id', d.person_id,
           'name', coalesce(nullif(btrim(a.display_name), ''), split_part(a.email, '@', 1)),
           'avatar_url', a.avatar_url,
           'running_since', d.clock_started_at,
           'minutes', round((t.past + CASE WHEN d.clock_started_at IS NULL THEN 0
                        ELSE work_seconds(d.clock_user_id, d.clock_started_at, clock_end(d.clock_started_at)) END) / 60.0)::integer)
         ORDER BY d.clock_started_at NULLS LAST, d.id), '[]'::jsonb)
    FROM viewer v
    JOIN doing d ON v.id IS NOT NULL AND (v.sees_all OR d.person_id = v.id)
    JOIN profiles a ON a.id = d.person_id AND a.is_active
    CROSS JOIN LATERAL (SELECT coalesce(sum(x.work_seconds), 0) AS past
                          FROM task_time_periods x WHERE x.roadmap_item_id = d.id) t;
$$;
REVOKE ALL ON FUNCTION public.live_clocks(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.live_clocks(boolean) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
