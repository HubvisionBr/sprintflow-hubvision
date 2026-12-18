-- Moedas e skins da Corrida da Inovação.
-- Só cria tabelas e funções novas: não altera nenhuma tabela nem função que já existe.
--   1. race_skins: catálogo. Cada skin pertence a uma temporada (o mês) e só pode ser comprada
--      do primeiro ao último dia útil dele. Depois some da loja e nunca mais volta.
--   2. wallet_ledger: extrato de moedas (entradas e saídas). O saldo é a soma. Ninguém grava
--      direto: só pelas funções abaixo.
--   3. wallet_months: meses já fechados, com a nota de cada pessoa (para conferência).
--   4. skin_inventory: skins de cada pessoa. skin_equipped: a que cada um está usando.
--   5. Funções: wallet_month_extra (dados da nota), wallet_close_month (só Admin fecha o mês),
--      wallet_state, wallet_welcome, wallet_buy, wallet_equip, wallet_adjust (estorno do Admin).
-- Rollback: supabase/rollbacks/20270116000000_moedas_e_skins_rollback.sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.race_skins (
  id text PRIMARY KEY,
  name text NOT NULL,
  rarity text NOT NULL CHECK (rarity IN ('comum', 'raro', 'epico', 'lendario', 'mitico')),
  price integer NOT NULL CHECK (price > 0),
  -- Primeiro dia do mês da temporada.
  season date NOT NULL CHECK (extract(day FROM season) = 1),
  sort integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.wallet_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount integer NOT NULL,
  reason text NOT NULL CHECK (reason IN ('mes', 'boas_vindas', 'compra', 'ajuste')),
  -- Mês fechado ("2026-12"), skin comprada ou motivo do ajuste.
  ref text NOT NULL,
  details jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Cada mês, boas-vindas e compra entram uma vez só por pessoa.
CREATE UNIQUE INDEX IF NOT EXISTS wallet_ledger_once
  ON public.wallet_ledger (user_id, reason, ref) WHERE reason <> 'ajuste';
CREATE INDEX IF NOT EXISTS wallet_ledger_user_idx ON public.wallet_ledger (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.wallet_months (
  month text PRIMARY KEY CHECK (month ~ '^\d{4}-\d{2}$'),
  closed_by uuid,
  closed_at timestamptz NOT NULL DEFAULT now(),
  grades jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS public.skin_inventory (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  skin_id text NOT NULL REFERENCES public.race_skins(id),
  price integer NOT NULL,
  bought_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, skin_id)
);

CREATE TABLE IF NOT EXISTS public.skin_equipped (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  skin_id text REFERENCES public.race_skins(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.race_skins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_months ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skin_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skin_equipped ENABLE ROW LEVEL SECURITY;

-- Todos veem o catálogo, as skins de cada um (aparecem no pódio) e os meses fechados.
-- O extrato, cada um vê o seu; o Admin vê todos. Gravação só pelas funções.
DROP POLICY IF EXISTS "race_skins_read" ON public.race_skins;
CREATE POLICY "race_skins_read" ON public.race_skins FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "skin_inventory_read" ON public.skin_inventory;
CREATE POLICY "skin_inventory_read" ON public.skin_inventory FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "skin_equipped_read" ON public.skin_equipped;
CREATE POLICY "skin_equipped_read" ON public.skin_equipped FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "wallet_months_read" ON public.wallet_months;
CREATE POLICY "wallet_months_read" ON public.wallet_months FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "wallet_ledger_read" ON public.wallet_ledger;
CREATE POLICY "wallet_ledger_read" ON public.wallet_ledger FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR coalesce(public.has_role(auth.uid(), 'admin'), false));

-- Primeira temporada: janeiro de 2027.
INSERT INTO public.race_skins (id, name, rarity, price, season, sort) VALUES
  ('2027-01-chopper', 'Tony Tony Chopper', 'comum', 60, '2027-01-01', 1),
  ('2027-01-usopp', 'Usopp', 'comum', 60, '2027-01-01', 2),
  ('2027-01-nami', 'Nami', 'raro', 100, '2027-01-01', 3),
  ('2027-01-franky', 'Franky', 'epico', 150, '2027-01-01', 4),
  ('2027-01-robin', 'Nico Robin', 'epico', 150, '2027-01-01', 5),
  ('2027-01-brook', 'Brook', 'epico', 150, '2027-01-01', 6),
  ('2027-01-zoro', 'Roronoa Zoro', 'lendario', 220, '2027-01-01', 7),
  ('2027-01-sanji', 'Sanji', 'lendario', 220, '2027-01-01', 8),
  ('2027-01-luffy', 'Monkey D. Luffy', 'mitico', 400, '2027-01-01', 9)
ON CONFLICT (id) DO NOTHING;

-- Dia de hoje em Brasília.
CREATE OR REPLACE FUNCTION public.wallet_today()
RETURNS date LANGUAGE sql STABLE SET search_path = public
AS $$ SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date $$;

-- Loja da temporada aberta: do primeiro ao último dia útil (seg a sex) do mês.
CREATE OR REPLACE FUNCTION public.wallet_shop_open(_season date)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public
AS $$
  WITH d AS (
    SELECT g::date AS day FROM generate_series(_season, (_season + interval '1 month' - interval '1 day'), interval '1 day') g
    WHERE extract(isodow FROM g) < 6
  )
  SELECT public.wallet_today() BETWEEN (SELECT min(day) FROM d) AND (SELECT max(day) FROM d)
$$;

CREATE OR REPLACE FUNCTION public.wallet_balance(_uid uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT coalesce(sum(amount), 0)::integer FROM public.wallet_ledger WHERE user_id = _uid $$;
REVOKE ALL ON FUNCTION public.wallet_balance(uuid) FROM PUBLIC, anon, authenticated;

-- O que a nota do mês precisa além dos dados da corrida (hall_of_fame_data).
CREATE OR REPLACE FUNCTION public.wallet_month_extra(_from timestamptz, _to timestamptz)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  d0 date := (_from AT TIME ZONE 'America/Sao_Paulo')::date;
  d1 date := (_to AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Não autorizado.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    -- Prazo (da atividade ou, sem ele, fim da sprint) no mês e não concluída até o fim dele.
    'pending', coalesce((
      SELECT jsonb_agg(jsonb_build_object('owner', owner, 'count', n))
      FROM (
        SELECT coalesce(r.assignee_id, r.user_id) AS owner, count(*) AS n
        FROM public.roadmap_items r
        LEFT JOIN public.sprints s ON s.id = r.sprint_id
        WHERE coalesce((r.due_date AT TIME ZONE 'America/Sao_Paulo')::date, s.end_date) >= d0
          AND coalesce((r.due_date AT TIME ZONE 'America/Sao_Paulo')::date, s.end_date) < d1
          AND NOT (r.status = 'done' AND coalesce(r.completed_at, r.updated_at) < _to)
        GROUP BY 1
      ) p), '[]'::jsonb),
    -- Dias em que a pessoa mexeu numa atividade ou usou o relógio.
    'active', coalesce((
      SELECT jsonb_agg(jsonb_build_object('user_id', user_id, 'day', day))
      FROM (
        SELECT DISTINCT user_id, to_char((created_at AT TIME ZONE 'America/Sao_Paulo')::date, 'YYYY-MM-DD') AS day
        FROM public.roadmap_item_activity
        WHERE created_at >= _from AND created_at < _to AND user_id IS NOT NULL
        UNION
        SELECT DISTINCT user_id, to_char((started_at AT TIME ZONE 'America/Sao_Paulo')::date, 'YYYY-MM-DD')
        FROM public.task_time_periods
        WHERE started_at >= _from AND started_at < _to AND user_id IS NOT NULL AND work_seconds > 0
      ) a), '[]'::jsonb),
    'entered_testing', (
      SELECT count(DISTINCT roadmap_item_id) FROM public.roadmap_item_activity
      WHERE action = 'status_change' AND to_value = 'testing' AND created_at >= _from AND created_at < _to),
    'people', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', id, 'is_qa', is_qa, 'created_at', created_at))
      FROM public.profiles WHERE coalesce(is_active, true)), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.wallet_month_extra(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wallet_month_extra(timestamptz, timestamptz) TO authenticated;

-- Fecha um mês: grava a nota e as moedas de cada pessoa. Só Admin, uma vez por mês, só mês
-- que já acabou. A nota é calculada no app (src/lib/wallet.ts) com os mesmos dados de todos.
CREATE OR REPLACE FUNCTION public.wallet_close_month(_month text, _grades jsonb)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  g jsonb;
  n integer := 0;
  total integer;
BEGIN
  IF NOT coalesce(public.has_role(auth.uid(), 'admin'), false) THEN
    RAISE EXCEPTION 'Só o Admin fecha o mês.' USING ERRCODE = '42501';
  END IF;
  IF _month !~ '^\d{4}-\d{2}$' OR _month < '2026-12' OR _month >= to_char(public.wallet_today(), 'YYYY-MM') THEN
    RAISE EXCEPTION 'Mês inválido ou ainda não acabou: %.', _month;
  END IF;
  IF jsonb_typeof(_grades) <> 'array' THEN
    RAISE EXCEPTION 'Notas inválidas.';
  END IF;
  INSERT INTO public.wallet_months (month, closed_by, grades) VALUES (_month, auth.uid(), _grades)
  ON CONFLICT (month) DO NOTHING;
  IF NOT FOUND THEN
    RETURN 0; -- outro Admin fechou primeiro
  END IF;
  FOR g IN SELECT * FROM jsonb_array_elements(_grades) LOOP
    -- Cada parte vai de 0 a 100; o bônus, até 100 do pódio + 20 por título (8 títulos).
    IF (g->>'delivery')::int NOT BETWEEN 0 AND 100 OR (g->>'quality')::int NOT BETWEEN 0 AND 100
       OR (g->>'steady')::int NOT BETWEEN 0 AND 100 OR (g->>'bonus')::int NOT BETWEEN 0 AND 260 THEN
      RAISE EXCEPTION 'Nota fora do limite.';
    END IF;
    total := (g->>'delivery')::int + (g->>'quality')::int + (g->>'steady')::int + (g->>'bonus')::int;
    CONTINUE WHEN total <= 0 OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = (g->>'id')::uuid);
    INSERT INTO public.wallet_ledger (user_id, amount, reason, ref, details, created_by)
    VALUES ((g->>'id')::uuid, total, 'mes', _month, g, auth.uid())
    ON CONFLICT DO NOTHING;
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.wallet_close_month(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wallet_close_month(text, jsonb) TO authenticated;

-- Saldo, extrato, skins e a que está usando, da própria pessoa.
CREATE OR REPLACE FUNCTION public.wallet_state()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Não autorizado.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'balance', public.wallet_balance(me),
    'history', coalesce((
      SELECT jsonb_agg(to_jsonb(l) - 'user_id' - 'created_by' ORDER BY l.created_at DESC)
      FROM (SELECT * FROM public.wallet_ledger WHERE user_id = me ORDER BY created_at DESC LIMIT 60) l), '[]'::jsonb),
    'owned', coalesce((SELECT jsonb_agg(skin_id) FROM public.skin_inventory WHERE user_id = me), '[]'::jsonb),
    'equipped', (SELECT skin_id FROM public.skin_equipped WHERE user_id = me),
    'closed', coalesce((SELECT jsonb_agg(month ORDER BY month) FROM public.wallet_months), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.wallet_state() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wallet_state() TO authenticated;

-- Quem chegou depois de dezembro de 2026 ganha 40 moedas uma vez (o preço de uma comum).
CREATE OR REPLACE FUNCTION public.wallet_welcome()
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Não autorizado.' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.wallet_ledger (user_id, amount, reason, ref)
  SELECT id, 40, 'boas_vindas', 'boas_vindas' FROM public.profiles
  WHERE id = auth.uid() AND created_at >= '2027-01-01'
  ON CONFLICT DO NOTHING;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.wallet_welcome() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wallet_welcome() TO authenticated;

-- Compra: confere a temporada, a janela da loja e o saldo; já veste a skin comprada.
CREATE OR REPLACE FUNCTION public.wallet_buy(_skin text)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
  s public.race_skins;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Não autorizado.' USING ERRCODE = '42501';
  END IF;
  -- Uma compra por vez para a mesma pessoa: o saldo não fica negativo com dois cliques.
  PERFORM pg_advisory_xact_lock(hashtext('wallet:' || me::text));
  SELECT * INTO s FROM public.race_skins WHERE id = _skin;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Skin não encontrada.';
  END IF;
  IF s.season <> date_trunc('month', public.wallet_today())::date OR NOT public.wallet_shop_open(s.season) THEN
    RAISE EXCEPTION 'Esta skin não está mais na loja.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.skin_inventory WHERE user_id = me AND skin_id = s.id) THEN
    RAISE EXCEPTION 'Você já tem esta skin.';
  END IF;
  IF public.wallet_balance(me) < s.price THEN
    RAISE EXCEPTION 'Moedas insuficientes.';
  END IF;
  INSERT INTO public.wallet_ledger (user_id, amount, reason, ref) VALUES (me, -s.price, 'compra', s.id);
  INSERT INTO public.skin_inventory (user_id, skin_id, price) VALUES (me, s.id, s.price);
  INSERT INTO public.skin_equipped (user_id, skin_id) VALUES (me, s.id)
  ON CONFLICT (user_id) DO UPDATE SET skin_id = excluded.skin_id, updated_at = now();
  RETURN public.wallet_state();
END;
$$;
REVOKE ALL ON FUNCTION public.wallet_buy(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wallet_buy(text) TO authenticated;

-- Vestir uma skin que a pessoa tem; null volta para a roupa original.
CREATE OR REPLACE FUNCTION public.wallet_equip(_skin text)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Não autorizado.' USING ERRCODE = '42501';
  END IF;
  IF _skin IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.skin_inventory WHERE user_id = me AND skin_id = _skin) THEN
    RAISE EXCEPTION 'Você não tem esta skin.';
  END IF;
  INSERT INTO public.skin_equipped (user_id, skin_id) VALUES (me, _skin)
  ON CONFLICT (user_id) DO UPDATE SET skin_id = excluded.skin_id, updated_at = now();
  RETURN public.wallet_state();
END;
$$;
REVOKE ALL ON FUNCTION public.wallet_equip(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wallet_equip(text) TO authenticated;

-- Estorno ou ajuste pelo Admin (fraude comprovada, correção). Fica no extrato com o motivo.
CREATE OR REPLACE FUNCTION public.wallet_adjust(_user uuid, _amount integer, _note text)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT coalesce(public.has_role(auth.uid(), 'admin'), false) THEN
    RAISE EXCEPTION 'Só o Admin ajusta moedas.' USING ERRCODE = '42501';
  END IF;
  IF _amount = 0 OR coalesce(trim(_note), '') = '' THEN
    RAISE EXCEPTION 'Informe o valor e o motivo.';
  END IF;
  INSERT INTO public.wallet_ledger (user_id, amount, reason, ref, created_by)
  VALUES (_user, _amount, 'ajuste', trim(_note), auth.uid());
  RETURN public.wallet_balance(_user);
END;
$$;
REVOKE ALL ON FUNCTION public.wallet_adjust(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wallet_adjust(uuid, integer, text) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
