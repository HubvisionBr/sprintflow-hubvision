-- Meus projetos: fixar e ordenar projetos (por pessoa) + números de cada card.
--
--   1. Tabela project_pins: os projetos que cada pessoa fixou, na ordem que ela escolheu.
--      Cada um vê e muda só os seus. Vale em qualquer computador.
--      Na primeira vez que a migration roda, cada pessoa ganha fixados os 3 projetos ativos
--      em que mais mexeu nos últimos 90 dias (para a tela não começar vazia).
--   2. set_project_pins(ids): grava a lista de fixados de quem está logado, na ordem dada
--      (fixar, tirar e arrastar usam a mesma função).
--   3. project_card_stats(): para cada projeto que a pessoa vê, tarefas abertas, atrasadas,
--      impedidas, último movimento e a sprint em andamento (concluídas/total do projeto nela).
--      Roda com as permissões de quem chama (RLS): só conta o que a pessoa já pode ver.
--      Substitui as duas leituras de TODAS as tarefas que a tela fazia.
--
-- Só cria coisas novas; não altera dados existentes.
-- Rollback em supabase/rollbacks/20261225000000_projetos_fixados_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Projetos fixados
-- ============================================================

DO $$
BEGIN
  IF to_regclass('public.project_pins') IS NULL THEN
    CREATE TABLE public.project_pins (
      user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
      project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
      position integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, project_id)
    );

    -- Começo: os 3 projetos ativos em que cada pessoa mais mexeu nos últimos 90 dias.
    -- Só roda quando a tabela acabou de ser criada (rodar de novo não refixa nada).
    INSERT INTO public.project_pins (user_id, project_id, position)
    SELECT x.user_id, x.project_id, x.rn - 1
      FROM (
        SELECT a.user_id,
               r.project_id,
               row_number() OVER (
                 PARTITION BY a.user_id
                 ORDER BY count(*) DESC, max(a.created_at) DESC
               )::int AS rn
          FROM public.roadmap_item_activity a
          JOIN public.roadmap_items r ON r.id = a.roadmap_item_id
          JOIN public.projects p ON p.id = r.project_id AND coalesce(p.status, 'active') = 'active'
          JOIN public.profiles pr ON pr.id = a.user_id
         WHERE a.created_at > now() - interval '90 days'
         GROUP BY a.user_id, r.project_id
      ) x
     WHERE x.rn <= 3
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS project_pins_project_idx ON public.project_pins (project_id);

ALTER TABLE public.project_pins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS project_pins_select ON public.project_pins;
CREATE POLICY project_pins_select ON public.project_pins
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS project_pins_insert ON public.project_pins;
CREATE POLICY project_pins_insert ON public.project_pins
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS project_pins_update ON public.project_pins;
CREATE POLICY project_pins_update ON public.project_pins
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS project_pins_delete ON public.project_pins;
CREATE POLICY project_pins_delete ON public.project_pins
  FOR DELETE TO authenticated USING (user_id = auth.uid());

REVOKE ALL ON public.project_pins FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_pins TO authenticated;

-- ============================================================
-- 2. Gravar a lista de fixados (na ordem)
-- ============================================================

-- Sem SECURITY DEFINER: roda como quem chama, então a RLS garante que só mexe nos próprios
-- fixados e só aceita projetos que a pessoa vê.
CREATE OR REPLACE FUNCTION public.set_project_pins(_project_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  ids uuid[] := coalesce(_project_ids, '{}');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para fixar projetos.' USING ERRCODE = '42501';
  END IF;
  IF coalesce(array_length(ids, 1), 0) > 200 THEN
    RAISE EXCEPTION 'Dá para fixar no máximo 200 projetos.' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.project_pins
   WHERE user_id = auth.uid()
     AND NOT (project_id = ANY (ids));

  INSERT INTO public.project_pins (user_id, project_id, position)
  SELECT auth.uid(), y.id, y.pos
    FROM (
      -- O mesmo projeto repetido na lista fica na primeira posição em que aparece.
      SELECT DISTINCT ON (x.id) x.id, (x.ord - 1)::int AS pos
        FROM unnest(ids) WITH ORDINALITY AS x(id, ord)
        JOIN public.projects p ON p.id = x.id
       ORDER BY x.id, x.ord
    ) y
  ON CONFLICT (user_id, project_id) DO UPDATE SET position = EXCLUDED.position;
END;
$$;

REVOKE ALL ON FUNCTION public.set_project_pins(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_project_pins(uuid[]) TO authenticated;

-- ============================================================
-- 3. Números dos cards
-- ============================================================

-- Sem SECURITY DEFINER: conta só as tarefas e sprints que quem chama já pode ver.
-- "Sprint em andamento" = sprint não encerrada cujo período inclui hoje (Brasília) e que tem
-- tarefa do projeto; com mais de uma, a que começou por último.
CREATE OR REPLACE FUNCTION public.project_card_stats()
RETURNS TABLE (
  project_id uuid,
  open_count integer,
  overdue_count integer,
  blocked_count integer,
  last_activity timestamptz,
  sprint_id uuid,
  sprint_title text,
  sprint_done integer,
  sprint_total integer
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH today AS (
    SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS d
  ),
  tasks AS (
    SELECT r.project_id, r.status, r.due_date, r.updated_at, r.sprint_id
      FROM public.roadmap_items r
     WHERE r.project_id IS NOT NULL
  ),
  running AS (
    SELECT DISTINCT ON (t.project_id) t.project_id, s.id, s.title
      FROM tasks t
      JOIN public.sprints s ON s.id = t.sprint_id
      CROSS JOIN today
     WHERE s.status <> 'completed'
       AND s.finished_at IS NULL
       AND s.start_date <= today.d
       AND s.end_date >= today.d
     ORDER BY t.project_id, s.start_date DESC, s.id
  )
  SELECT t.project_id,
         count(*) FILTER (WHERE t.status <> 'done')::int,
         count(*) FILTER (WHERE t.status <> 'done' AND t.due_date IS NOT NULL
                            AND t.due_date::date < (SELECT d FROM today))::int,
         count(*) FILTER (WHERE t.status = 'blocked')::int,
         max(t.updated_at),
         rs.id,
         rs.title,
         count(*) FILTER (WHERE rs.id IS NOT NULL AND t.sprint_id = rs.id AND t.status = 'done')::int,
         count(*) FILTER (WHERE rs.id IS NOT NULL AND t.sprint_id = rs.id)::int
    FROM tasks t
    LEFT JOIN running rs ON rs.project_id = t.project_id
   GROUP BY t.project_id, rs.id, rs.title;
$$;

REVOKE ALL ON FUNCTION public.project_card_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.project_card_stats() TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Conferência: as 3 linhas devem mostrar "ok" (e a 4ª, quantos fixados começaram).
SELECT 'project_pins' AS item,
       CASE WHEN to_regclass('public.project_pins') IS NOT NULL THEN 'ok' ELSE 'faltando' END AS status
UNION ALL
SELECT 'set_project_pins',
       CASE WHEN to_regprocedure('public.set_project_pins(uuid[])') IS NOT NULL THEN 'ok' ELSE 'faltando' END
UNION ALL
SELECT 'project_card_stats',
       CASE WHEN to_regprocedure('public.project_card_stats()') IS NOT NULL THEN 'ok' ELSE 'faltando' END
UNION ALL
SELECT 'fixados no começo', (SELECT count(*)::text FROM public.project_pins);
