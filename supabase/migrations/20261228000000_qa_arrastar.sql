-- Quadro do Teste com arrastar: duas funções novas do QA.
--
--   qa_stop_test(_item_id): "Em teste" -> "Para testar" (desfaz o "começar teste").
--   qa_reopen(_item_id, _reason): "Aprovadas" -> "Reprovadas" (até 30 dias depois da aprovação).
--     Volta para "Em andamento", desfaz a aprovação, conta a reprovação e avisa o responsável.
--
-- A trava da semana fechada já deixa passar as ações do QA (sprintflow.qa_action = 'on').
-- completed_at é limpo pelo gatilho de status ao sair de "Concluído".
-- Pode rodar mais de uma vez.
-- Rollback em supabase/rollbacks/20261228000000_qa_arrastar_rollback.sql.

BEGIN;

CREATE OR REPLACE FUNCTION public.qa_stop_test(_item_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.roadmap_items%ROWTYPE;
BEGIN
  r := public.qa_lock_testing_item(_item_id);
  IF r.qa_state IS DISTINCT FROM 'testing' THEN
    RAISE EXCEPTION 'Esta atividade não está em teste agora.' USING ERRCODE = '23514';
  END IF;

  PERFORM set_config('sprintflow.qa_action', 'on', true);
  UPDATE public.roadmap_items
     SET qa_state = 'waiting', qa_started_at = NULL, qa_tester_id = NULL
   WHERE id = _item_id;
  PERFORM set_config('sprintflow.qa_action', 'off', true);

  RETURN jsonb_build_object('id', _item_id, 'status', 'testing', 'qa_state', 'waiting');
END;
$$;

REVOKE ALL ON FUNCTION public.qa_stop_test(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.qa_stop_test(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.qa_reopen(_item_id uuid, _reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
  r public.roadmap_items%ROWTYPE;
  reason text := nullif(btrim(coalesce(_reason, '')), '');
BEGIN
  IF me IS NULL OR NOT (public.has_role(me, 'admin') OR public.is_qa(me)) THEN
    RAISE EXCEPTION 'Só o QA ou um Admin pode fazer isso.' USING ERRCODE = '42501';
  END IF;
  IF reason IS NULL THEN
    RAISE EXCEPTION 'Escreva o motivo da reprovação.' USING ERRCODE = '23514';
  END IF;

  SELECT * INTO r FROM public.roadmap_items WHERE id = _item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Atividade não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF r.status IS DISTINCT FROM 'done'
     OR r.qa_approved_at IS NULL
     OR r.qa_approved_at < now() - interval '30 days' THEN
    RAISE EXCEPTION 'Só dá para reprovar atividades aprovadas nos últimos 30 dias.' USING ERRCODE = '23514';
  END IF;

  PERFORM set_config('sprintflow.qa_action', 'on', true);
  UPDATE public.roadmap_items
     SET status = 'in_progress',
         qa_approved_at = NULL,
         qa_approved_by = NULL,
         qa_state = NULL,
         qa_reject_count = qa_reject_count + 1,
         qa_last_reject_reason = left(reason, 2000),
         qa_last_rejected_at = now(),
         qa_last_rejected_by = me
   WHERE id = _item_id;
  PERFORM set_config('sprintflow.qa_action', 'off', true);

  PERFORM public.notify_user(
    coalesce(r.assignee_id, r.user_id), 'qa_rejected',
    'Reprovada no teste: ' || r.title, reason, _item_id);

  RETURN jsonb_build_object('id', _item_id, 'status', 'in_progress');
END;
$$;

REVOKE ALL ON FUNCTION public.qa_reopen(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.qa_reopen(uuid, text) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
