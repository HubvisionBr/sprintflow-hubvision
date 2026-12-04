-- Apontamento de tempo trabalhado em MINUTOS.
--
-- O que muda:
--   1. roadmap_items ganha actual_minutes e estimated_minutes (inteiros) e os valores
--      atuais em horas são convertidos (2,5 h -> 150 min).
--   2. Gatilho roadmap_item_sync_minutes_trg mantém as colunas de minutos e de horas
--      sempre iguais, nos dois sentidos:
--        - quem grava minutos (app novo) preenche as horas (90 min -> 1,5 h);
--        - quem grava horas (site antigo, endpoint de IA com actual_hours) preenche os minutos.
--      O nome começa com "roadmap_item_sync" para rodar ANTES de track_roadmap_item_trg e
--      validate_roadmap_item_trigger (gatilhos BEFORE rodam em ordem alfabética).
--   3. Concluir passa a exigir actual_minutes > 0 (mensagem em minutos).
--   4. Fotos de sprint (início e encerramento) passam a ter também os minutos; as fotos
--      antigas recebem os minutos calculados a partir das horas, sem perder as horas.
--
-- IMPORTANTE: NÃO remover roadmap_items.actual_hours nem estimated_hours.
-- A edge function team-reports (resumo do WhatsApp e dados do n8n) lê actual_hours,
-- e o gatilho deste arquivo é o que mantém essa coluna preenchida.
--
-- Depende da migration 20261126000000_onda1_fundacao.sql.
-- Rollback em supabase/rollbacks/20261201000000_minutos_apontados_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Colunas novas e conversão do que já existe
-- ============================================================

ALTER TABLE public.roadmap_items
  ADD COLUMN IF NOT EXISTS actual_minutes integer,
  ADD COLUMN IF NOT EXISTS estimated_minutes integer;

COMMENT ON COLUMN public.roadmap_items.actual_minutes IS
  'Minutos efetivamente gastos na tarefa. Obrigatório ao concluir. Sincronizado com actual_hours.';
COMMENT ON COLUMN public.roadmap_items.estimated_minutes IS
  'Minutos estimados para a tarefa. Sincronizado com estimated_hours.';
COMMENT ON COLUMN public.roadmap_items.actual_hours IS
  'Horas gastas, mantidas pelo gatilho a partir de actual_minutes. Lida pela edge function team-reports: não remover.';
COMMENT ON COLUMN public.roadmap_items.estimated_hours IS
  'Horas estimadas, mantidas pelo gatilho a partir de estimated_minutes.';

-- Conversão. Desliga os gatilhos de usuário só nesta atualização: ela não muda status,
-- então não deve gerar histórico, mexer em updated_at nem disparar validações.
ALTER TABLE public.roadmap_items DISABLE TRIGGER USER;

UPDATE public.roadmap_items
   SET actual_minutes = round(actual_hours * 60)::integer
 WHERE actual_hours IS NOT NULL AND actual_minutes IS NULL;

UPDATE public.roadmap_items
   SET estimated_minutes = round(estimated_hours * 60)::integer
 WHERE estimated_hours IS NOT NULL AND estimated_minutes IS NULL;

ALTER TABLE public.roadmap_items ENABLE TRIGGER USER;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'roadmap_items_actual_minutes_check') THEN
    ALTER TABLE public.roadmap_items
      ADD CONSTRAINT roadmap_items_actual_minutes_check CHECK (actual_minutes IS NULL OR actual_minutes >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'roadmap_items_estimated_minutes_check') THEN
    ALTER TABLE public.roadmap_items
      ADD CONSTRAINT roadmap_items_estimated_minutes_check CHECK (estimated_minutes IS NULL OR estimated_minutes >= 0);
  END IF;
END $$;

-- ============================================================
-- 2. Sincronização minutos <-> horas
--    Minutos têm prioridade: se a mesma gravação mudar os dois, valem os minutos.
--    Horas com 4 casas: 50 min -> 0,8333 h, que volta exatamente para 50 min.
-- ============================================================

CREATE OR REPLACE FUNCTION public.sync_roadmap_item_minutes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Tempo gasto
  IF TG_OP = 'INSERT' THEN
    IF NEW.actual_minutes IS NOT NULL THEN
      NEW.actual_hours := round(NEW.actual_minutes::numeric / 60, 4);
    ELSIF NEW.actual_hours IS NOT NULL THEN
      NEW.actual_minutes := round(NEW.actual_hours * 60)::integer;
    END IF;
  ELSIF NEW.actual_minutes IS DISTINCT FROM OLD.actual_minutes THEN
    NEW.actual_hours := CASE WHEN NEW.actual_minutes IS NULL THEN NULL
                             ELSE round(NEW.actual_minutes::numeric / 60, 4) END;
  ELSIF NEW.actual_hours IS DISTINCT FROM OLD.actual_hours THEN
    NEW.actual_minutes := CASE WHEN NEW.actual_hours IS NULL THEN NULL
                               ELSE round(NEW.actual_hours * 60)::integer END;
  END IF;

  -- Tempo estimado
  IF TG_OP = 'INSERT' THEN
    IF NEW.estimated_minutes IS NOT NULL THEN
      NEW.estimated_hours := round(NEW.estimated_minutes::numeric / 60, 4);
    ELSIF NEW.estimated_hours IS NOT NULL THEN
      NEW.estimated_minutes := round(NEW.estimated_hours * 60)::integer;
    END IF;
  ELSIF NEW.estimated_minutes IS DISTINCT FROM OLD.estimated_minutes THEN
    NEW.estimated_hours := CASE WHEN NEW.estimated_minutes IS NULL THEN NULL
                                ELSE round(NEW.estimated_minutes::numeric / 60, 4) END;
  ELSIF NEW.estimated_hours IS DISTINCT FROM OLD.estimated_hours THEN
    NEW.estimated_minutes := CASE WHEN NEW.estimated_hours IS NULL THEN NULL
                                  ELSE round(NEW.estimated_hours * 60)::integer END;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_roadmap_item_minutes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS roadmap_item_sync_minutes_trg ON public.roadmap_items;
CREATE TRIGGER roadmap_item_sync_minutes_trg
  BEFORE INSERT OR UPDATE ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.sync_roadmap_item_minutes();

-- ============================================================
-- 3. Concluir exige minutos gastos (resto igual à Onda 1)
-- ============================================================

CREATE OR REPLACE FUNCTION public.validate_roadmap_item()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.difficulty_level IS NOT NULL
       AND NEW.difficulty_level NOT IN ('easy', 'medium', 'hard') THEN
        RAISE EXCEPTION 'difficulty_level deve ser easy, medium ou hard';
    END IF;

    IF NEW.task_type IS NOT NULL
       AND NEW.task_type NOT IN ('BE', 'FE', 'DB', 'N8N') THEN
        RAISE EXCEPTION 'task_type deve ser BE, FE, DB ou N8N';
    END IF;

    IF NEW.status = 'done' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'done') THEN
        -- Exige minutos gastos ao concluir (vale para todos, inclusive IA e n8n).
        -- O gatilho de sincronização já converteu horas em minutos antes daqui.
        IF NEW.actual_minutes IS NULL OR NEW.actual_minutes <= 0 THEN
            RAISE EXCEPTION 'Informe quantos minutos foram gastos para concluir a tarefa.'
                USING ERRCODE = '23514';
        END IF;

        -- Quem pode concluir. Sem usuário logado (endpoint de IA / service_role) a
        -- chamada já foi autenticada pelo segredo do endpoint.
        IF auth.uid() IS NOT NULL
           AND NOT public.can_complete_roadmap_item(auth.uid(), NEW.user_id, NEW.assignee_id, NEW.project_id, NEW.sprint_id) THEN
            RAISE EXCEPTION 'Só o criador, o responsável, o dono do projeto ou da sprint, ou um admin pode concluir esta tarefa.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

-- ============================================================
-- 4. Fotos das sprints com minutos
-- ============================================================

CREATE OR REPLACE FUNCTION public.sprint_scope_snapshot(_sprint_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'taken_at', now(),
    'task_count', count(*),
    'estimated_hours', coalesce(sum(estimated_hours), 0),
    'estimated_minutes', coalesce(sum(estimated_minutes), 0),
    'task_ids', coalesce(jsonb_agg(id), '[]'::jsonb)
  )
  FROM public.roadmap_items
  WHERE sprint_id = _sprint_id;
$$;

CREATE OR REPLACE FUNCTION public.complete_sprint(
  _sprint_id uuid,
  _destination text DEFAULT 'backlog',
  _target_sprint_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  s public.sprints%ROWTYPE;
  open_ids uuid[];
  snap jsonb;
  moved integer := 0;
BEGIN
  SELECT * INTO s FROM public.sprints WHERE id = _sprint_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sprint não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF s.status = 'completed' THEN
    RAISE EXCEPTION 'Esta sprint já foi encerrada.' USING ERRCODE = '23514';
  END IF;
  IF _destination NOT IN ('next', 'backlog', 'keep') THEN
    RAISE EXCEPTION 'Destino inválido: use next, backlog ou keep.' USING ERRCODE = '22023';
  END IF;
  IF _destination = 'next' THEN
    IF _target_sprint_id IS NULL OR _target_sprint_id = _sprint_id OR NOT EXISTS (
      SELECT 1 FROM public.sprints t
       WHERE t.id = _target_sprint_id
         AND t.project_id IS NOT DISTINCT FROM s.project_id
         AND t.status <> 'completed'
    ) THEN
      RAISE EXCEPTION 'Escolha uma sprint aberta do mesmo projeto.' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT coalesce(array_agg(id ORDER BY task_number), '{}')
    INTO open_ids
    FROM public.roadmap_items
   WHERE sprint_id = _sprint_id AND status <> 'done';

  SELECT jsonb_build_object(
           'closed_at', now(),
           'done_count', count(*) FILTER (WHERE status = 'done'),
           'open_count', count(*) FILTER (WHERE status <> 'done'),
           'done_hours', coalesce(sum(actual_hours) FILTER (WHERE status = 'done'), 0),
           'done_minutes', coalesce(sum(actual_minutes) FILTER (WHERE status = 'done'), 0),
           'estimated_hours', coalesce(sum(estimated_hours), 0),
           'estimated_minutes', coalesce(sum(estimated_minutes), 0),
           'added_after_start', count(*) FILTER (WHERE added_after_sprint_start),
           'carried_in', count(*) FILTER (WHERE carry_over_count > 0),
           'open_task_ids', to_jsonb(open_ids),
           'destination', _destination,
           'target_sprint_id', _target_sprint_id
         )
    INTO snap
    FROM public.roadmap_items
   WHERE sprint_id = _sprint_id;

  IF _destination <> 'keep' AND cardinality(open_ids) > 0 THEN
    UPDATE public.roadmap_items
       SET sprint_id = CASE WHEN _destination = 'next' THEN _target_sprint_id END,
           carry_over_count = carry_over_count + 1
     WHERE id = ANY (open_ids);
    GET DIAGNOSTICS moved = ROW_COUNT;
  END IF;

  UPDATE public.sprints
     SET status = 'completed',
         finished_at = now(),
         close_snapshot = snap || jsonb_build_object('moved', moved)
   WHERE id = _sprint_id;

  RETURN snap || jsonb_build_object('moved', moved);
END;
$$;

REVOKE ALL ON FUNCTION public.complete_sprint(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_sprint(uuid, text, uuid) TO authenticated;

-- Fotos antigas: acrescenta os minutos calculados das horas (as horas continuam lá).
-- Gatilhos desligados para não mexer no updated_at das sprints.
ALTER TABLE public.sprints DISABLE TRIGGER USER;

UPDATE public.sprints
   SET start_snapshot = start_snapshot || jsonb_build_object(
         'estimated_minutes', round(coalesce((start_snapshot->>'estimated_hours')::numeric, 0) * 60)::integer)
 WHERE start_snapshot IS NOT NULL AND NOT start_snapshot ? 'estimated_minutes';

UPDATE public.sprints
   SET close_snapshot = close_snapshot || jsonb_build_object(
         'done_minutes', round(coalesce((close_snapshot->>'done_hours')::numeric, 0) * 60)::integer,
         'estimated_minutes', round(coalesce((close_snapshot->>'estimated_hours')::numeric, 0) * 60)::integer)
 WHERE close_snapshot IS NOT NULL AND NOT close_snapshot ? 'done_minutes';

ALTER TABLE public.sprints ENABLE TRIGGER USER;

COMMIT;

NOTIFY pgrst, 'reload schema';
