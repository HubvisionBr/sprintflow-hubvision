-- Horas disponíveis por pessoa (Etapa 1B do Planning semanal).
--
--   1. profiles.work_minutes_per_day: jornada diária em minutos (padrão 480 = 8h;
--      estagiário costuma ser 360 = 6h). Minutos, como todo tempo da plataforma.
--   2. profiles.work_days: dias da semana em que a pessoa trabalha, no padrão ISO
--      (1 = segunda … 7 = domingo). Padrão: segunda a sexta.
--   3. set_work_capacity: só o Admin muda esses dois campos. A pessoa continua podendo
--      mudar só apelido e foto (permissão por coluna, de 20261104000000).
--
-- O total da semana é calculado (jornada × dias de trabalho), não guardado.
-- Rollback em supabase/rollbacks/20261210000000_jornada_pessoas_rollback.sql.

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS work_minutes_per_day integer NOT NULL DEFAULT 480,
  ADD COLUMN IF NOT EXISTS work_days smallint[] NOT NULL DEFAULT '{1,2,3,4,5}';

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_work_minutes_per_day_range;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_work_minutes_per_day_range
  CHECK (work_minutes_per_day BETWEEN 0 AND 720);

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_work_days_valid;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_work_days_valid
  CHECK (work_days <@ '{1,2,3,4,5,6,7}'::smallint[]);

COMMENT ON COLUMN public.profiles.work_minutes_per_day IS
  'Jornada diária em minutos (480 = 8h). Usada na carga semanal do Planning. Só Admin muda.';
COMMENT ON COLUMN public.profiles.work_days IS
  'Dias de trabalho, ISO: 1 = segunda … 7 = domingo. Só Admin muda.';

CREATE OR REPLACE FUNCTION public.set_work_capacity(
  _user_id uuid,
  _minutes_per_day integer,
  _work_days smallint[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Só o Admin muda a jornada das pessoas.' USING ERRCODE = '42501';
  END IF;
  IF _minutes_per_day IS NULL OR _minutes_per_day < 0 OR _minutes_per_day > 720 THEN
    RAISE EXCEPTION 'A jornada precisa ficar entre 0 e 12 horas por dia.' USING ERRCODE = '23514';
  END IF;
  IF _work_days IS NULL OR NOT (_work_days <@ '{1,2,3,4,5,6,7}'::smallint[]) THEN
    RAISE EXCEPTION 'Dias de trabalho inválidos.' USING ERRCODE = '23514';
  END IF;

  UPDATE public.profiles
     SET work_minutes_per_day = _minutes_per_day,
         work_days = (SELECT coalesce(array_agg(DISTINCT d ORDER BY d), '{}') FROM unnest(_work_days) d)
   WHERE id = _user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pessoa não encontrada.' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.set_work_capacity(uuid, integer, smallint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_work_capacity(uuid, integer, smallint[]) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
