-- Tempo do relógio ao lado do tempo informado pela pessoa.
--   1. task_clock_minutes: o total que o relógio mediu numa atividade (todos os períodos, inclusive
--      os que a pessoa trocou por outro valor, mais o que está contando agora). Só referência: o que
--      vale nas horas, nos relatórios e na tela do Gestor continua sendo actual_minutes.
--      Roda com a permissão de quem chama: a pessoa só vê o relógio das atividades que já enxerga.
--   2. manager_sprint: cada atividade passa a trazer clock_minutes (só troca um trecho; o resto da
--      função fica como está no banco).
-- Depende de 20270109000000_relogio.sql e 20270110000000_horas_do_gestor.sql.
-- Pode rodar antes do site e mais de uma vez. Sem ela, o site só não mostra a linha do relógio.
-- Rollback: supabase/rollbacks/20270114000000_tempo_do_relogio_rollback.sql
BEGIN;

CREATE OR REPLACE FUNCTION public.task_clock_minutes(_item_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT round((
           coalesce((SELECT sum(p.work_seconds) FROM task_time_periods p WHERE p.roadmap_item_id = r.id), 0)
           + CASE WHEN r.clock_started_at IS NOT NULL
                  THEN work_seconds(r.clock_user_id, r.clock_started_at, clock_end(r.clock_started_at)) ELSE 0 END
         ) / 60.0)::integer
    FROM roadmap_items r WHERE r.id = _item_id;
$$;
REVOKE ALL ON FUNCTION public.task_clock_minutes(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.task_clock_minutes(uuid) TO authenticated, service_role;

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

SELECT pg_temp.sf_swap('manager_sprint(uuid)',
  $t$'time_measured', r.time_measured, 'actual_minutes', r.actual_minutes,$t$,
  $t$'time_measured', r.time_measured, 'clock_minutes', public.task_clock_minutes(r.id), 'actual_minutes', r.actual_minutes,$t$);

COMMIT;

NOTIFY pgrst, 'reload schema';
