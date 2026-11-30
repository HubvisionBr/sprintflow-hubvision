-- Desfaz a migration 20261203000000_impedimentos_demanda.sql (volta para a Fase 1).
-- Fica fora de supabase/migrations de propósito: a CLI nunca roda isto sozinha.
--
-- As demandas já criadas continuam como tarefas comuns no backlog. A coluna
-- demand_task_id fica (sem uso); a Parte B, opcional, apaga.

BEGIN;

DROP TRIGGER IF EXISTS roadmap_item_demand_done_trg ON public.roadmap_items;
DROP FUNCTION IF EXISTS public.resolve_impediments_by_demand();
DROP FUNCTION IF EXISTS public.create_impediment_demand(uuid, uuid, text);

-- block_roadmap_item de 3 parâmetros, como na Fase 1.
DROP FUNCTION IF EXISTS public.block_roadmap_item(uuid, text, text, uuid, text);

CREATE OR REPLACE FUNCTION public.block_roadmap_item(
  _item_id uuid,
  _category text,
  _justification text
)
RETURNS public.task_impediments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  it public.roadmap_items%ROWTYPE;
  imp public.task_impediments;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_access_roadmap_item(_item_id, auth.uid()) THEN
    RAISE EXCEPTION 'Você não tem acesso a esta tarefa.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO it FROM public.roadmap_items WHERE id = _item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tarefa não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF it.status = 'blocked' THEN
    RAISE EXCEPTION 'Esta tarefa já está impedida.' USING ERRCODE = '23514';
  END IF;
  IF it.status = 'done' THEN
    RAISE EXCEPTION 'Tarefa concluída não pode ser impedida. Reabra a tarefa antes.' USING ERRCODE = '23514';
  END IF;
  IF char_length(btrim(coalesce(_justification, ''))) < 10 THEN
    RAISE EXCEPTION 'Explique o impedimento com pelo menos 10 caracteres.' USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.task_impediments (roadmap_item_id, project_id, category, justification, previous_status, created_by)
  VALUES (_item_id, it.project_id, _category, btrim(_justification), it.status, auth.uid())
  RETURNING * INTO imp;

  UPDATE public.roadmap_items SET status = 'blocked' WHERE id = _item_id;

  RETURN imp;
END;
$$;

REVOKE ALL ON FUNCTION public.block_roadmap_item(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.block_roadmap_item(uuid, text, text) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ---------- Parte B (opcional) ----------
-- ALTER TABLE public.task_impediments DROP COLUMN IF EXISTS demand_task_id;
-- NOTIFY pgrst, 'reload schema';
