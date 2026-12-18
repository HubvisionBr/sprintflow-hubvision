-- Tira o tempo do relógio das telas. Nada gravado é apagado.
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

SELECT pg_temp.sf_swap('manager_sprint(uuid)',
  $t$'time_measured', r.time_measured, 'clock_minutes', public.task_clock_minutes(r.id), 'actual_minutes', r.actual_minutes,$t$,
  $t$'time_measured', r.time_measured, 'actual_minutes', r.actual_minutes,$t$);

DROP FUNCTION IF EXISTS public.task_clock_minutes(uuid);

COMMIT;

NOTIFY pgrst, 'reload schema';
