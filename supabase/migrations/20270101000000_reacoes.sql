-- Reações entre colegas na Semana do time (elogio, cobrança e zoeira).
--
--   1. Tabela team_reactions: quem mandou o quê para quem, e se a pessoa já viu a animação.
--      Ninguém lê nem escreve direto nela: só pelas funções abaixo.
--   2. profiles.reactions_enabled: cada pessoa liga ou desliga o recebimento em Meu perfil.
--   3. send_reaction(_to, _reaction): manda uma reação. Limite de 5 por dia (Brasília) para
--      cada colega; não dá para reagir a si mesmo, a conta desativada ou a quem desligou.
--   4. my_unseen_reactions(): as que chegaram para mim e ainda não vi (últimos 7 dias).
--   5. mark_reactions_seen(_ids): marca as minhas como vistas (cada animação toca uma vez).
--   6. team_reactions_summary(_from, _to): os ELOGIOS do período (públicos), quem desligou e
--      quantas já mandei hoje. Cobrança e zoeira nunca saem daqui: só quem recebe vê.
--
-- Só cria coisas novas; não altera dados existentes. Pode rodar mais de uma vez.
-- Rollback em supabase/rollbacks/20270101000000_reacoes_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Tabela
-- ============================================================

CREATE TABLE IF NOT EXISTS public.team_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  receiver_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reaction text NOT NULL CHECK (reaction IN (
    'clap', 'fire', 'rocket', 'trophy',
    'angry', 'clock', 'eyes', 'turtle',
    'laugh', 'tomato', 'sleep', 'clown'
  )),
  created_at timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz,
  CHECK (sender_id <> receiver_id)
);

COMMENT ON TABLE public.team_reactions IS
  'Reações da Semana do time. clap/fire/rocket/trophy são elogios (públicos); as outras só quem recebe vê.';

CREATE INDEX IF NOT EXISTS team_reactions_unseen_idx
  ON public.team_reactions (receiver_id, created_at) WHERE seen_at IS NULL;
CREATE INDEX IF NOT EXISTS team_reactions_sender_idx
  ON public.team_reactions (sender_id, receiver_id, created_at);
CREATE INDEX IF NOT EXISTS team_reactions_created_idx
  ON public.team_reactions (created_at);

-- Sem políticas de propósito: o acesso é só pelas funções.
ALTER TABLE public.team_reactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_reactions FROM PUBLIC, anon, authenticated;

-- Excluir uma conta passa o que era dela para outra (transfer_user_data). Reação não pode
-- trocar de dono, senão apareceria como mandada por quem não mandou: ela some com a conta.
CREATE OR REPLACE FUNCTION public.team_reactions_keep_people()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.sender_id IS DISTINCT FROM OLD.sender_id OR NEW.receiver_id IS DISTINCT FROM OLD.receiver_id THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS team_reactions_keep_people_trg ON public.team_reactions;
CREATE TRIGGER team_reactions_keep_people_trg
  BEFORE UPDATE ON public.team_reactions
  FOR EACH ROW EXECUTE FUNCTION public.team_reactions_keep_people();

-- ============================================================
-- 2. Ligar e desligar em Meu perfil (a pessoa só muda a própria linha, pela RLS de profiles)
-- ============================================================

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS reactions_enabled boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN public.profiles.reactions_enabled IS 'false = a pessoa não recebe reações na Semana do time.';
GRANT UPDATE (reactions_enabled) ON public.profiles TO authenticated;

-- ============================================================
-- 3. Mandar
-- ============================================================

CREATE OR REPLACE FUNCTION public.send_reaction(_to uuid, _reaction text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
  target public.profiles%ROWTYPE;
  used integer;
BEGIN
  IF me IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = me AND is_active) THEN
    RAISE EXCEPTION 'Não autorizado.' USING ERRCODE = '42501';
  END IF;
  IF _to = me THEN
    RAISE EXCEPTION 'Não dá para reagir a você mesmo.' USING ERRCODE = '22023';
  END IF;
  IF _reaction IS NULL OR _reaction NOT IN (
    'clap', 'fire', 'rocket', 'trophy',
    'angry', 'clock', 'eyes', 'turtle',
    'laugh', 'tomato', 'sleep', 'clown'
  ) THEN
    RAISE EXCEPTION 'Reação desconhecida.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO target FROM public.profiles WHERE id = _to;
  IF NOT FOUND OR NOT target.is_active THEN
    RAISE EXCEPTION 'Essa pessoa não está mais ativa no SprintFlow.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT target.reactions_enabled THEN
    RAISE EXCEPTION 'Essa pessoa desligou as reações.' USING ERRCODE = 'P0001';
  END IF;

  -- Dois cliques ao mesmo tempo não passam do limite.
  PERFORM pg_advisory_xact_lock(hashtextextended('team_reactions:' || me::text || ':' || _to::text, 0));
  SELECT count(*) INTO used
    FROM public.team_reactions
   WHERE sender_id = me
     AND receiver_id = _to
     AND (created_at AT TIME ZONE 'America/Sao_Paulo')::date = public.team_today();
  IF used >= 5 THEN
    RAISE EXCEPTION 'Você já mandou 5 reações para essa pessoa hoje. Amanhã tem mais.' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.team_reactions (sender_id, receiver_id, reaction) VALUES (me, _to, _reaction);
  RETURN jsonb_build_object('left_today', 4 - used);
END;
$$;

-- ============================================================
-- 4 e 5. Receber
-- ============================================================

CREATE OR REPLACE FUNCTION public.my_unseen_reactions()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id,
           'reaction', x.reaction,
           'created_at', x.created_at,
           'sender_id', x.sender_id,
           'sender_name', x.sender_name
         ) ORDER BY x.created_at), '[]'::jsonb)
    FROM (
      SELECT r.id, r.reaction, r.created_at, r.sender_id,
             coalesce(nullif(btrim(s.display_name), ''), nullif(split_part(s.email, '@', 1), ''), 'Alguém do time') AS sender_name
        FROM public.team_reactions r
        JOIN public.profiles me ON me.id = r.receiver_id AND me.reactions_enabled
        JOIN public.profiles s ON s.id = r.sender_id
       WHERE r.receiver_id = auth.uid()
         AND r.seen_at IS NULL
         AND r.created_at > now() - interval '7 days'
       ORDER BY r.created_at DESC
       LIMIT 100
    ) x;
$$;

CREATE OR REPLACE FUNCTION public.mark_reactions_seen(_ids uuid[])
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.team_reactions
     SET seen_at = now()
   WHERE receiver_id = auth.uid()
     AND seen_at IS NULL
     AND id = ANY (coalesce(_ids, '{}'::uuid[]));
$$;

-- ============================================================
-- 6. O que a Semana do time mostra para todo mundo
-- ============================================================

CREATE OR REPLACE FUNCTION public.team_reactions_summary(_from date, _to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Não autorizado.' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'praise', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'receiver_id', g.receiver_id, 'reaction', g.reaction, 'count', g.total, 'from', g.senders
             ) ORDER BY g.total DESC, g.reaction)
        FROM (
          SELECT r.receiver_id, r.reaction, count(*)::int AS total,
                 jsonb_agg(DISTINCT coalesce(nullif(btrim(s.display_name), ''), nullif(split_part(s.email, '@', 1), ''), 'Alguém do time')) AS senders
            FROM public.team_reactions r
            JOIN public.profiles s ON s.id = r.sender_id
            JOIN public.profiles t ON t.id = r.receiver_id AND t.reactions_enabled
           WHERE r.reaction IN ('clap', 'fire', 'rocket', 'trophy')
             AND r.created_at >= (_from::timestamp AT TIME ZONE 'America/Sao_Paulo')
             AND r.created_at < ((_to + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo')
           GROUP BY r.receiver_id, r.reaction
        ) g
    ), '[]'::jsonb),
    'off', coalesce((
      SELECT jsonb_agg(p.id) FROM public.profiles p WHERE NOT p.reactions_enabled OR NOT p.is_active
    ), '[]'::jsonb),
    'sent_today', coalesce((
      SELECT jsonb_object_agg(d.receiver_id, d.total)
        FROM (
          SELECT receiver_id, count(*)::int AS total
            FROM public.team_reactions
           WHERE sender_id = me
             AND (created_at AT TIME ZONE 'America/Sao_Paulo')::date = public.team_today()
           GROUP BY receiver_id
        ) d
    ), '{}'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.team_reactions_keep_people() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.send_reaction(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_unseen_reactions() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_reactions_seen(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.team_reactions_summary(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_reaction(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_unseen_reactions() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_reactions_seen(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.team_reactions_summary(date, date) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Conferência: as duas colunas precisam vir "ok".
SELECT
  CASE WHEN to_regclass('public.team_reactions') IS NOT NULL THEN 'ok' ELSE 'faltando' END AS tabela_reacoes,
  CASE WHEN to_regprocedure('public.send_reaction(uuid, text)') IS NOT NULL THEN 'ok' ELSE 'faltando' END AS mandar_reacao;
