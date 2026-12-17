-- Desfaz 20270113000000_participantes_do_planning.sql.
-- A lista de participantes de cada planning é perdida; as atividades ficam com quem estão.
BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.sf_swap(_fn text, _from text, _to text) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE
  def text := replace(pg_get_functiondef(('public.' || _fn)::regprocedure), E'\r', '');
BEGIN
  _from := replace(_from, E'\r', '');
  _to := replace(_to, E'\r', '');
  IF position(_from IN def) = 0 AND position(_to IN def) > 0 THEN
    RETURN;
  END IF;
  IF (length(def) - length(replace(def, _from, ''))) / length(_from) <> 1 THEN
    RAISE EXCEPTION '% mudou: não achei o trecho "%".', _fn, _from;
  END IF;
  EXECUTE replace(def, _from, _to);
END;
$f$;

SELECT pg_temp.sf_swap('manager_sprint(uuid)', $t$       WHERE p.is_active
         -- Com participantes escolhidos, as horas são só as deles; sem, vale o time todo.
         AND CASE WHEN w.participants IS NOT NULL THEN p.id = ANY (w.participants)
                  ELSE coalesce(p.email, '') NOT ILIKE 'old\_%'
                   AND NOT EXISTS (SELECT 1 FROM public.manager_access g WHERE g.user_id = p.id AND g.kind = 'manager') END
    ), '[]'::jsonb),
    'has_participants', w.participants IS NOT NULL$t$, $t$       WHERE p.is_active AND coalesce(p.email, '') NOT ILIKE 'old\_%'
         AND NOT EXISTS (SELECT 1 FROM public.manager_access g WHERE g.user_id = p.id AND g.kind = 'manager')
    ), '[]'::jsonb)$t$);

DROP FUNCTION IF EXISTS public.set_planning_participants(uuid, uuid[], jsonb);
DROP FUNCTION IF EXISTS public.planning_open_work(uuid);
DROP FUNCTION IF EXISTS public.planning_open_items(uuid);
ALTER TABLE public.weekly_plannings DROP COLUMN IF EXISTS participants;

COMMIT;

NOTIFY pgrst, 'reload schema';
