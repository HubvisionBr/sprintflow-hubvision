-- Desfaz 20261209000000_sprints_antigas.sql.
-- Volta delete_sprint à versão de 20261208000000_sprints_equipe.sql (exclui mesmo com tarefa
-- concluída) e apaga app_settings e as colunas de "Manter".

BEGIN;

DROP FUNCTION IF EXISTS public.review_old_sprints(text, uuid[], text);

CREATE OR REPLACE FUNCTION public.delete_sprint(_sprint_id uuid, _justification text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s public.sprints%ROWTYPE;
  moved integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_access_sprint(_sprint_id, auth.uid()) THEN
    RAISE EXCEPTION 'Você não tem acesso a esta sprint.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO s FROM public.sprints WHERE id = _sprint_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sprint não encontrada.' USING ERRCODE = 'P0002';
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

ALTER TABLE public.sprints
  DROP COLUMN IF EXISTS review_kept_at,
  DROP COLUMN IF EXISTS review_kept_by;

DROP TRIGGER IF EXISTS app_settings_touch_trg ON public.app_settings;
DROP FUNCTION IF EXISTS public.touch_app_settings();
DROP TABLE IF EXISTS public.app_settings;

COMMIT;

NOTIFY pgrst, 'reload schema';
