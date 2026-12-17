-- Participantes do planning: quem entra em cada planning. As atividades vão só para eles e as
-- horas disponíveis são a soma das horas deles (jornada x dias úteis, menos folgas).
--   1. weekly_plannings.participants: lista de pessoas. NULL = ninguém escolheu ainda e tudo
--      segue como antes (o time todo). planning_capacity continua guardando só folga e ajuste
--      de horas: ela é travada depois de finalizar e não serve para guardar quem participa.
--   2. planning_open_work(planning): atividades em aberto por pessoa (só Admin), para a tela
--      saber o que precisa mudar de mãos quando alguém sai.
--   3. set_planning_participants(planning, pessoas, troca): grava a lista e, junto, passa as
--      atividades em aberto de quem saiu. "troca" é {"quem saiu": "quem recebe" ou null}.
--      O que já foi concluído fica com quem fez. Só Admin, em preparação ou em andamento.
--   4. manager_sprint: "people" passa a ser só os participantes, quando houver.
-- Não grava participante em nenhum planning existente. Pode rodar antes do site e mais de uma vez.
-- Depende de 20270110000000_horas_do_gestor.sql.
-- Rollback: supabase/rollbacks/20270113000000_participantes_do_planning_rollback.sql
BEGIN;

ALTER TABLE public.weekly_plannings ADD COLUMN IF NOT EXISTS participants uuid[];
COMMENT ON COLUMN public.weekly_plannings.participants IS
  'Quem participa deste planning. NULL = não escolhido: vale o time todo, como antes.';

-- O que está em aberto em um planning, com o responsável. Uso interno.
CREATE OR REPLACE FUNCTION public.planning_open_items(_planning_id uuid)
RETURNS TABLE (source text, item_id uuid, assignee_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 'draft', d.id, d.assignee_id
    FROM public.weekly_plannings w JOIN public.planning_drafts d ON d.planning_id = w.id
   WHERE w.id = _planning_id AND w.status = 'preparing' AND d.decision = 'include'
  UNION ALL
  SELECT 'task', r.id, r.assignee_id
    FROM public.weekly_plannings w
    CROSS JOIN LATERAL public.manager_scope(w.id) m
    JOIN public.roadmap_items r ON r.id = m.item_id
   WHERE w.id = _planning_id AND w.status = 'active' AND m.planned AND NOT m.carried AND r.status <> 'done'
  UNION ALL
  SELECT 'inbox', i.id, i.assignee_id
    FROM public.weekly_plannings w
    CROSS JOIN LATERAL public.manager_inbox(w.id) m
    JOIN public.inbox_items i ON i.id = m.item_id
   WHERE w.id = _planning_id AND w.status = 'active' AND m.planned;
$$;
REVOKE ALL ON FUNCTION public.planning_open_items(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.planning_open_work(_planning_id uuid)
RETURNS TABLE (user_id uuid, items integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT coalesce(public.has_role(auth.uid(), 'admin'), false) THEN
    RAISE EXCEPTION 'Só o Admin vê os participantes do planning.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT o.assignee_id, count(*)::integer
      FROM public.planning_open_items(_planning_id) o
     GROUP BY o.assignee_id;
END;
$$;
REVOKE ALL ON FUNCTION public.planning_open_work(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planning_open_work(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_planning_participants(
  _planning_id uuid,
  _user_ids uuid[],
  _reassign jsonb DEFAULT '{}'::jsonb
)
RETURNS public.weekly_plannings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  w public.weekly_plannings;
  ids uuid[];
  swap jsonb := coalesce(_reassign, '{}'::jsonb);
  moving record;
BEGIN
  IF NOT coalesce(public.has_role(auth.uid(), 'admin'), false) THEN
    RAISE EXCEPTION 'Só o Admin escolhe os participantes do planning.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO w FROM public.weekly_plannings WHERE id = _planning_id FOR UPDATE;
  IF w.id IS NULL THEN
    RAISE EXCEPTION 'Planning não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF w.status = 'closed' THEN
    RAISE EXCEPTION 'Este planning já foi fechado e não muda mais.' USING ERRCODE = '23514';
  END IF;

  SELECT array_agg(p.id ORDER BY p.id) INTO ids
    FROM public.profiles p WHERE p.id = ANY (_user_ids) AND p.is_active;
  IF ids IS NULL THEN
    RAISE EXCEPTION 'Escolha pelo menos um participante.' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_each_text(swap) s WHERE s.value IS NOT NULL AND NOT (s.value::uuid = ANY (ids))) THEN
    RAISE EXCEPTION 'As atividades só podem ir para quem participa do planning.' USING ERRCODE = '23514';
  END IF;

  FOR moving IN
    SELECT o.source, o.item_id, o.assignee_id
      FROM public.planning_open_items(_planning_id) o
     WHERE o.assignee_id IS NOT NULL AND NOT (o.assignee_id = ANY (ids))
  LOOP
    IF NOT (swap ? moving.assignee_id::text) THEN
      RAISE EXCEPTION 'Quem saiu ainda tem atividades em aberto. Escolha para quem passar.' USING ERRCODE = '23514';
    END IF;
    IF moving.source = 'draft' THEN
      UPDATE public.planning_drafts SET assignee_id = (swap ->> moving.assignee_id::text)::uuid WHERE id = moving.item_id;
    ELSIF moving.source = 'inbox' THEN
      UPDATE public.inbox_items SET assignee_id = (swap ->> moving.assignee_id::text)::uuid WHERE id = moving.item_id;
    ELSE
      -- Quem recebe entra na equipe do projeto, como ao finalizar o planning.
      INSERT INTO public.project_members (project_id, user_id)
      SELECT r.project_id, (swap ->> moving.assignee_id::text)::uuid
        FROM public.roadmap_items r
       WHERE r.id = moving.item_id AND r.project_id IS NOT NULL AND swap ->> moving.assignee_id::text IS NOT NULL
         AND NOT public.is_project_member(r.project_id, (swap ->> moving.assignee_id::text)::uuid)
      ON CONFLICT DO NOTHING;
      UPDATE public.roadmap_items SET assignee_id = (swap ->> moving.assignee_id::text)::uuid WHERE id = moving.item_id;
    END IF;
  END LOOP;

  UPDATE public.weekly_plannings SET participants = ids WHERE id = _planning_id RETURNING * INTO w;
  RETURN w;
END;
$$;
REVOKE ALL ON FUNCTION public.set_planning_participants(uuid, uuid[], jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_planning_participants(uuid, uuid[], jsonb) TO authenticated;

-- A tela do Gestor: horas disponíveis só dos participantes. Troca só esse trecho da função que
-- está no banco; se ele mudou, para tudo sem alterar nada.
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

SELECT pg_temp.sf_swap('manager_sprint(uuid)', $t$       WHERE p.is_active AND coalesce(p.email, '') NOT ILIKE 'old\_%'
         AND NOT EXISTS (SELECT 1 FROM public.manager_access g WHERE g.user_id = p.id AND g.kind = 'manager')
    ), '[]'::jsonb)$t$, $t$       WHERE p.is_active
         -- Com participantes escolhidos, as horas são só as deles; sem, vale o time todo.
         AND CASE WHEN w.participants IS NOT NULL THEN p.id = ANY (w.participants)
                  ELSE coalesce(p.email, '') NOT ILIKE 'old\_%'
                   AND NOT EXISTS (SELECT 1 FROM public.manager_access g WHERE g.user_id = p.id AND g.kind = 'manager') END
    ), '[]'::jsonb),
    'has_participants', w.participants IS NOT NULL$t$);

COMMIT;

NOTIFY pgrst, 'reload schema';
