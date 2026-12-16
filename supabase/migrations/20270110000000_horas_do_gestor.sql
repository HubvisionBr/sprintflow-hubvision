-- Horas por pessoa e por dia na tela do Gestor (só leitura), com as atividades da sprint.
--   measured: relógio, com os períodos em paralelo contados uma vez só (união).
--   informed: minutos digitados ou vindos da integração, no dia da entrega. Não se somam: um é
--   tempo de relógio da pessoa, o outro é o que alguém informou por atividade.
-- Depende de 20270109000000_relogio.sql. Pode rodar mais de uma vez.
-- Rollback: supabase/rollbacks/20270110000000_horas_do_gestor_rollback.sql
BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.sf_swap(_fn text, _from text, _to text) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE
  def text := replace(pg_get_functiondef(('public.' || _fn)::regprocedure), E'\r', '');
BEGIN
  IF position(_from IN def) = 0 AND position(_to IN def) > 0 THEN
    RETURN;
  END IF;
  IF (length(def) - length(replace(def, _from, ''))) / length(_from) <> 1 THEN
    RAISE EXCEPTION '% mudou: não achei o trecho "%".', _fn, _from;
  END IF;
  EXECUTE replace(def, _from, _to);
END;
$f$;

SELECT pg_temp.sf_swap('manager_sprint(uuid)', $t$'estimated_minutes', r.estimated_minutes, 'actual_minutes',$t$, $t$'estimated_minutes', r.estimated_minutes, 'time_measured', r.time_measured, 'actual_minutes',$t$);

CREATE OR REPLACE FUNCTION public.manager_hours(_planning_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.assert_manager();
  RETURN (
    WITH w AS (
      SELECT * FROM weekly_plannings WHERE id = _planning_id AND status <> 'preparing'
    ), item AS (
      SELECT r.*, m.carried,
             (CASE WHEN r.status = 'done' THEN coalesce(r.completed_at, r.updated_at)
                   ELSE coalesce(r.qa_entered_at, r.status_changed_at, r.updated_at) END
              AT TIME ZONE 'America/Sao_Paulo')::date AS day
        FROM w CROSS JOIN LATERAL manager_scope(w.id) m JOIN roadmap_items r ON r.id = m.item_id
    ), period AS (
      -- Entregue com outro valor (time_measured = false): vale o informado, não o relógio.
      SELECT p.user_id, p.started_at, p.ended_at
        FROM item JOIN task_time_periods p ON p.roadmap_item_id = item.id
       WHERE item.time_measured OR NOT p.counted
      UNION ALL
      SELECT clock_user_id, clock_started_at, clock_end(clock_started_at) FROM item WHERE clock_started_at IS NOT NULL
    ), united AS (
      SELECT user_id, (started_at AT TIME ZONE 'America/Sao_Paulo')::date AS day, range_agg(tstzrange(started_at, ended_at)) AS spans
        FROM period WHERE user_id IS NOT NULL GROUP BY 1, 2
    ), entry AS (
      SELECT user_id, day,
             (SELECT coalesce(sum(work_seconds(united.user_id, lower(s), upper(s))), 0) FROM unnest(spans) s WHERE NOT isempty(s)) AS secs,
             0 AS informed, 0 AS done
        FROM united
      UNION ALL
      SELECT coalesce(assignee_id, user_id), day, 0,
             CASE WHEN time_measured THEN 0 ELSE coalesce(actual_minutes, 0) END,
             (status = 'done')::int
        FROM item WHERE NOT carried AND (status = 'done' OR (NOT time_measured AND actual_minutes > 0))
    ), total AS (
      SELECT e.user_id, e.day, round(sum(e.secs) / 60.0)::integer AS measured, sum(e.informed)::integer AS informed, sum(e.done)::integer AS done
        FROM entry e, w WHERE e.day BETWEEN w.week_start AND w.week_end GROUP BY 1, 2
    )
    SELECT coalesce(jsonb_agg(jsonb_build_object(
             'user_id', t.user_id, 'name', coalesce(nullif(btrim(a.display_name), ''), split_part(a.email, '@', 1)),
             'avatar_url', a.avatar_url, 'date', t.day, 'measured', t.measured, 'informed', t.informed, 'done', t.done)
             ORDER BY t.day), '[]'::jsonb)
      FROM total t JOIN profiles a ON a.id = t.user_id
     WHERE t.measured > 0 OR t.informed > 0 OR t.done > 0
  );
END;
$$;
REVOKE ALL ON FUNCTION public.manager_hours(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_hours(uuid) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
