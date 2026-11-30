-- Impedimentos — Fase 2: o impedimento pode gerar uma DEMANDA.
--
-- A demanda é uma tarefa comum, criada no backlog do projeto (sem sprint), atribuída a um
-- responsável que é membro do projeto. O impedimento guarda o id dela (demand_task_id),
-- e as duas telas mostram o link uma para a outra.
--
-- Quando a demanda é concluída, o impedimento se resolve sozinho e a tarefa impedida volta
-- para a coluna de onde saiu. Se essa volta não for possível (ex.: a tarefa depende de outra
-- ainda aberta), o impedimento continua aberto e a conclusão da demanda não é afetada.
--
-- Depende de 20261202000000_impedimentos.sql.
-- Rollback em supabase/rollbacks/20261203000000_impedimentos_demanda_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Ligação impedimento -> demanda
-- ============================================================

ALTER TABLE public.task_impediments
  ADD COLUMN IF NOT EXISTS demand_task_id uuid REFERENCES public.roadmap_items(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.task_impediments.demand_task_id IS
  'Demanda criada para resolver o impedimento. Concluir a demanda resolve o impedimento.';

CREATE INDEX IF NOT EXISTS task_impediments_demand_idx
  ON public.task_impediments (demand_task_id) WHERE demand_task_id IS NOT NULL;

-- ============================================================
-- 2. Criar a demanda de um impedimento aberto
--    Serve para o impedimento que acabou de ser sinalizado e para um que já estava aberto.
-- ============================================================

CREATE OR REPLACE FUNCTION public.create_impediment_demand(
  _item_id uuid,
  _assignee_id uuid,
  _title text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  it public.roadmap_items%ROWTYPE;
  imp public.task_impediments%ROWTYPE;
  demand_id uuid;
  demand_title text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_access_roadmap_item(_item_id, auth.uid()) THEN
    RAISE EXCEPTION 'Você não tem acesso a esta tarefa.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO it FROM public.roadmap_items WHERE id = _item_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tarefa não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF it.project_id IS NULL THEN
    RAISE EXCEPTION 'Só dá para criar demanda em tarefas de um projeto.' USING ERRCODE = '23514';
  END IF;

  SELECT * INTO imp FROM public.task_impediments
   WHERE roadmap_item_id = _item_id AND resolved_at IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Esta tarefa não tem impedimento aberto.' USING ERRCODE = 'P0002';
  END IF;
  IF imp.demand_task_id IS NOT NULL THEN
    RAISE EXCEPTION 'Este impedimento já tem uma demanda.' USING ERRCODE = '23505';
  END IF;

  IF _assignee_id IS NULL OR NOT public.is_project_member(it.project_id, _assignee_id) THEN
    RAISE EXCEPTION 'O responsável pela demanda precisa ser membro do projeto.' USING ERRCODE = '23514';
  END IF;

  demand_title := left(coalesce(nullif(btrim(_title), ''), 'Destravar: ' || it.title), 160);

  INSERT INTO public.roadmap_items (
    title, description, status, priority, project_id, sprint_id, user_id, assignee_id
  ) VALUES (
    demand_title,
    'Demanda para destravar a tarefa "' || it.title || '".' || chr(10) || chr(10) ||
      'Impedimento: ' || imp.justification,
    'backlog',
    CASE WHEN it.priority IN ('high', 'critical') THEN it.priority ELSE 'high' END,
    it.project_id,
    NULL,
    auth.uid(),
    _assignee_id
  )
  RETURNING id INTO demand_id;

  UPDATE public.task_impediments SET demand_task_id = demand_id WHERE id = imp.id;

  RETURN demand_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_impediment_demand(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_impediment_demand(uuid, uuid, text) TO authenticated;

-- ============================================================
-- 3. Sinalizar impedimento já criando a demanda (opcional)
--    Substitui a versão de 3 parâmetros: dois overloads com valores padrão deixariam a
--    chamada ambígua para o PostgREST.
-- ============================================================

DROP FUNCTION IF EXISTS public.block_roadmap_item(uuid, text, text);

CREATE OR REPLACE FUNCTION public.block_roadmap_item(
  _item_id uuid,
  _category text,
  _justification text,
  _demand_assignee_id uuid DEFAULT NULL,
  _demand_title text DEFAULT NULL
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

  -- Tudo numa transação: se a demanda falhar (ex.: responsável fora do projeto), nada fica.
  IF _demand_assignee_id IS NOT NULL THEN
    PERFORM public.create_impediment_demand(_item_id, _demand_assignee_id, _demand_title);
    SELECT * INTO imp FROM public.task_impediments WHERE id = imp.id;
  END IF;

  RETURN imp;
END;
$$;

REVOKE ALL ON FUNCTION public.block_roadmap_item(uuid, text, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.block_roadmap_item(uuid, text, text, uuid, text) TO authenticated;

-- ============================================================
-- 4. Demanda concluída -> impedimento resolvido e tarefa de volta
-- ============================================================

CREATE OR REPLACE FUNCTION public.resolve_impediments_by_demand()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  imp public.task_impediments%ROWTYPE;
BEGIN
  FOR imp IN
    SELECT * FROM public.task_impediments
     WHERE demand_task_id = NEW.id AND resolved_at IS NULL
  LOOP
    BEGIN
      UPDATE public.task_impediments
         SET resolved_at = now(),
             resolved_by = auth.uid(),
             resolution_note = 'Resolvido automaticamente: a demanda "' || NEW.title || '" foi concluída.'
       WHERE id = imp.id;

      UPDATE public.roadmap_items
         SET status = imp.previous_status
       WHERE id = imp.roadmap_item_id AND status = 'blocked';
    EXCEPTION WHEN OTHERS THEN
      -- Não dá para devolver a tarefa (ex.: dependência aberta): o impedimento continua
      -- aberto para alguém resolver à mão, e a demanda fica concluída normalmente.
      RAISE NOTICE 'Impedimento % não resolvido automaticamente: %', imp.id, SQLERRM;
    END;
  END LOOP;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_impediments_by_demand() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS roadmap_item_demand_done_trg ON public.roadmap_items;
CREATE TRIGGER roadmap_item_demand_done_trg
  AFTER UPDATE OF status ON public.roadmap_items
  FOR EACH ROW
  WHEN (NEW.status = 'done' AND OLD.status IS DISTINCT FROM 'done')
  EXECUTE FUNCTION public.resolve_impediments_by_demand();

COMMIT;

NOTIFY pgrst, 'reload schema';
