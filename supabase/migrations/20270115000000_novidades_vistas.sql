-- Janela de novidades: o que cada pessoa já viu.
--   1. news_seen: uma linha por pessoa e novidade (o id da novidade vem do site, em src/lib/whats-new.ts).
--      Cada um só lê e grava as próprias linhas.
--   2. my_seen_news(): os ids que a pessoa logada já viu.
--   3. mark_news_seen(ids): marca como vistas (repetir não faz mal).
-- Pode rodar antes do site e mais de uma vez. Sem ela, o site guarda as vistas só no navegador.
-- Rollback: supabase/rollbacks/20270115000000_novidades_vistas_rollback.sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.news_seen (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  news_id text NOT NULL CHECK (length(news_id) BETWEEN 1 AND 120),
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, news_id)
);
COMMENT ON TABLE public.news_seen IS 'Novidades da plataforma que cada pessoa já viu (janela de novidades).';

ALTER TABLE public.news_seen ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own seen news" ON public.news_seen;
CREATE POLICY "Own seen news" ON public.news_seen FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Mark own seen news" ON public.news_seen;
CREATE POLICY "Mark own seen news" ON public.news_seen FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
REVOKE ALL ON public.news_seen FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.news_seen TO authenticated;
GRANT ALL ON public.news_seen TO service_role;

CREATE OR REPLACE FUNCTION public.my_seen_news()
RETURNS text[]
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT coalesce(array_agg(news_id ORDER BY news_id), '{}') FROM news_seen WHERE user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.my_seen_news() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_seen_news() TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_news_seen(_ids text[])
RETURNS void
LANGUAGE sql
VOLATILE
SET search_path = public
AS $$
  INSERT INTO news_seen (user_id, news_id)
  SELECT auth.uid(), id FROM unnest(_ids) AS id
   WHERE auth.uid() IS NOT NULL AND length(id) BETWEEN 1 AND 120
  ON CONFLICT (user_id, news_id) DO NOTHING;
$$;
REVOKE ALL ON FUNCTION public.mark_news_seen(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_news_seen(text[]) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
