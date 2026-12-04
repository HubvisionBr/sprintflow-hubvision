-- Sprints antigas para revisar (Etapa 1A do Planning semanal).
--
--   1. app_settings: configurações gerais da plataforma (linha única). Começa com
--      stale_sprint_months = 3: sprint não encerrada cujo prazo acabou há mais de 3 meses
--      entra no bloco "Sprints antigas para revisar". Todos leem; só Admin muda.
--   2. sprints.review_kept_at / review_kept_by: quem decidiu "Manter" a sprint antiga
--      (ela sai da lista de revisão e volta para a lista de prazo vencido).
--   3. delete_sprint: passa a RECUSAR sprint com tarefa concluída. Antes, excluir jogava até
--      as tarefas concluídas no backlog e perdia o histórico (velocidade, troféus).
--   4. review_old_sprints: encerra, exclui ou mantém várias sprints antigas de uma vez,
--      tudo ou nada, com o motivo registrado em Movimentações.
--
-- Depende de 20261208000000_sprints_equipe.sql.
-- Rollback em supabase/rollbacks/20261209000000_sprints_antigas_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Configurações gerais
-- ============================================================

CREATE TABLE IF NOT EXISTS public.app_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  stale_sprint_months integer NOT NULL DEFAULT 3 CHECK (stale_sprint_months BETWEEN 1 AND 24),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

COMMENT ON TABLE public.app_settings IS
  'Configurações gerais da plataforma (linha única). Todos leem; só Admin muda.';
COMMENT ON COLUMN public.app_settings.stale_sprint_months IS
  'Sprint não encerrada com prazo vencido há mais destes meses vai para "Sprints antigas para revisar".';

INSERT INTO public.app_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated read app settings" ON public.app_settings;
CREATE POLICY "Authenticated read app settings"
ON public.app_settings FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "Admins update app settings" ON public.app_settings;
CREATE POLICY "Admins update app settings"
ON public.app_settings FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

REVOKE ALL ON public.app_settings FROM authenticated, anon;
GRANT SELECT ON public.app_settings TO authenticated;
GRANT UPDATE (stale_sprint_months) ON public.app_settings TO authenticated;
GRANT ALL ON public.app_settings TO service_role;

CREATE OR REPLACE FUNCTION public.touch_app_settings()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS app_settings_touch_trg ON public.app_settings;
CREATE TRIGGER app_settings_touch_trg
  BEFORE UPDATE ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION public.touch_app_settings();

-- ============================================================
-- 2. "Manter" sprint antiga
-- ============================================================

ALTER TABLE public.sprints
  ADD COLUMN IF NOT EXISTS review_kept_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_kept_by uuid;

COMMENT ON COLUMN public.sprints.review_kept_at IS
  'Quando alguém decidiu manter esta sprint antiga aberta (sai da lista de revisão).';

-- ============================================================
-- 3. Excluir sprint: nunca com tarefa concluída
-- ============================================================

CREATE OR REPLACE FUNCTION public.delete_sprint(_sprint_id uuid, _justification text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s public.sprints%ROWTYPE;
  done_count integer;
  moved integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_access_sprint(_sprint_id, auth.uid()) THEN
    RAISE EXCEPTION 'Você não tem acesso a esta sprint.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO s FROM public.sprints WHERE id = _sprint_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sprint não encontrada.' USING ERRCODE = 'P0002';
  END IF;

  SELECT count(*) INTO done_count
    FROM public.roadmap_items WHERE sprint_id = _sprint_id AND status = 'done';
  IF done_count > 0 THEN
    RAISE EXCEPTION 'A sprint "%" tem % tarefa(s) concluída(s). Encerre em vez de excluir.', s.title, done_count
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (SELECT 1 FROM public.roadmap_items WHERE sprint_id = _sprint_id) THEN
    IF char_length(btrim(coalesce(_justification, ''))) < 10 THEN
      RAISE EXCEPTION 'Explique por que a sprint será excluída: as tarefas dela voltam para o backlog.'
        USING ERRCODE = '23514';
    END IF;
    PERFORM set_config('sprintflow.reason',
      'Sprint "' || s.title || '" excluída: ' || btrim(_justification), true);
    UPDATE public.roadmap_items SET sprint_id = NULL WHERE sprint_id = _sprint_id;
    GET DIAGNOSTICS moved = ROW_COUNT;
    PERFORM set_config('sprintflow.reason', '', true);
  END IF;

  DELETE FROM public.sprints WHERE id = _sprint_id;
  RETURN moved;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_sprint(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_sprint(uuid, text) TO authenticated;

-- ============================================================
-- 4. Revisar várias sprints antigas de uma vez
-- ============================================================

-- _action: 'close' (encerrar: concluídas ficam, abertas vão ao backlog),
--          'delete' (só sprints sem tarefa concluída) ou 'keep' (manter aberta).
-- Tudo ou nada: se uma sprint falhar, nenhuma muda.
CREATE OR REPLACE FUNCTION public.review_old_sprints(
  _action text,
  _sprint_ids uuid[],
  _justification text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  months integer;
  cutoff date;
  sid uuid;
  s public.sprints%ROWTYPE;
  why text := btrim(coalesce(_justification, ''));
  n_sprints integer := 0;
  n_backlog integer := 0;
  moved integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501';
  END IF;
  IF _action NOT IN ('close', 'delete', 'keep') THEN
    RAISE EXCEPTION 'Ação inválida: use close, delete ou keep.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(cardinality(_sprint_ids), 0) = 0 THEN
    RAISE EXCEPTION 'Escolha ao menos uma sprint.' USING ERRCODE = '23514';
  END IF;
  IF _action IN ('close', 'delete') AND char_length(why) < 10 THEN
    RAISE EXCEPTION 'Escreva o motivo (pelo menos 10 letras).' USING ERRCODE = '23514';
  END IF;

  SELECT coalesce((SELECT stale_sprint_months FROM public.app_settings WHERE id), 3) INTO months;
  cutoff := ((now() AT TIME ZONE 'America/Sao_Paulo')::date - make_interval(months => months))::date;

  FOR sid IN SELECT DISTINCT x FROM unnest(_sprint_ids) x LOOP
    IF NOT public.can_access_sprint(sid, auth.uid()) THEN
      RAISE EXCEPTION 'Você não tem acesso a uma das sprints escolhidas.' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO s FROM public.sprints WHERE id = sid FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Uma das sprints escolhidas não existe mais.' USING ERRCODE = 'P0002';
    END IF;
    IF s.status = 'completed' OR s.finished_at IS NOT NULL THEN
      RAISE EXCEPTION 'A sprint "%" já foi encerrada.', s.title USING ERRCODE = '23514';
    END IF;
    IF s.end_date >= cutoff THEN
      RAISE EXCEPTION 'A sprint "%" ainda não é antiga (prazo há menos de % meses).', s.title, months
        USING ERRCODE = '23514';
    END IF;

    IF _action = 'keep' THEN
      UPDATE public.sprints SET review_kept_at = now(), review_kept_by = auth.uid() WHERE id = sid;

    ELSIF _action = 'close' THEN
      -- Encerra guardando a foto com as tarefas ainda dentro; depois manda as abertas
      -- para o backlog com o motivo escrito pela pessoa.
      PERFORM public.complete_sprint(sid, 'keep', NULL);
      PERFORM set_config('sprintflow.reason',
        'Revisão de sprints antigas, "' || s.title || '" encerrada: ' || why, true);
      UPDATE public.roadmap_items
         SET sprint_id = NULL,
             carry_over_count = carry_over_count + 1
       WHERE sprint_id = sid AND status <> 'done';
      GET DIAGNOSTICS moved = ROW_COUNT;
      PERFORM set_config('sprintflow.reason', '', true);
      UPDATE public.sprints
         SET close_snapshot = coalesce(close_snapshot, '{}'::jsonb) || jsonb_build_object(
               'destination', 'backlog',
               'moved', moved,
               'to_backlog', moved,
               'review', true,
               'justification', why)
       WHERE id = sid;
      n_backlog := n_backlog + moved;

    ELSE
      -- delete_sprint recusa sprint com tarefa concluída.
      n_backlog := n_backlog + public.delete_sprint(sid, 'Revisão de sprints antigas: ' || why);
    END IF;

    n_sprints := n_sprints + 1;
  END LOOP;

  RETURN jsonb_build_object('action', _action, 'sprints', n_sprints, 'to_backlog', n_backlog);
END;
$$;

REVOKE ALL ON FUNCTION public.review_old_sprints(text, uuid[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_old_sprints(text, uuid[], text) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
