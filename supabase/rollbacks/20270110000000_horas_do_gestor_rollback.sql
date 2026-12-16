-- Tira as horas por pessoa e dia. Nada gravado é apagado.
BEGIN;
DROP FUNCTION IF EXISTS public.manager_hours(uuid);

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

SELECT pg_temp.sf_swap('manager_sprint(uuid)', $t$'estimated_minutes', r.estimated_minutes, 'time_measured', r.time_measured, 'actual_minutes',$t$, $t$'estimated_minutes', r.estimated_minutes, 'actual_minutes',$t$);
COMMIT;

NOTIFY pgrst, 'reload schema';
