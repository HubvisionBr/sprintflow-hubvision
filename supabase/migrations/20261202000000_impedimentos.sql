-- Impedimentos das tarefas (Fase 1).
--
-- Uma tarefa pode ficar "Impedida" (status 'blocked') quando alguém justifica por que não
-- consegue avançar. O impedimento guarda o motivo, a justificativa, de onde a tarefa saiu
-- (para voltar para lá) e, ao resolver, quem resolveu e como.
--
--   1. status 'blocked' passa a ser aceito em roadmap_items.
--   2. Tabela task_impediments (histórico; no máximo um aberto por tarefa).
--      Leitura: quem acessa a tarefa. Escrita: só pelas funções abaixo (não há política de
--      INSERT/UPDATE/DELETE para o app), então todo impedimento tem justificativa.
--   3. block_roadmap_item(...) e resolve_roadmap_item_impediment(...).
--   4. Gatilho de guarda: ninguém coloca 'blocked' sem um impedimento aberto, e sair de
--      'blocked' por qualquer caminho (ex.: endpoint de IA) fecha o impedimento aberto.
--   5. Ajustes: impedir não conta como "começar" (started_at) e a regra de dependência
--      continua valendo para quem sai de "A fazer" passando por Impedida.
--
-- Depende de 20261126000000_onda1_fundacao.sql e 20261201000000_minutos_apontados.sql.
-- Rollback em supabase/rollbacks/20261202000000_impedimentos_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Novo status
-- ============================================================

ALTER TABLE public.roadmap_items DROP CONSTRAINT IF EXISTS roadmap_items_status_check;
ALTER TABLE public.roadmap_items ADD CONSTRAINT roadmap_items_status_check
  CHECK (status IN ('backlog', 'in_progress', 'testing', 'blocked', 'done'));

-- ============================================================
-- 2. Tabela de impedimentos
-- ============================================================

CREATE TABLE IF NOT EXISTS public.task_impediments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  roadmap_item_id uuid NOT NULL REFERENCES public.roadmap_items(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('person', 'task', 'study', 'external', 'technical', 'other')),
  justification text NOT NULL CHECK (char_length(btrim(justification)) BETWEEN 10 AND 1000),
  previous_status text NOT NULL CHECK (previous_status IN ('backlog', 'in_progress', 'testing')),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution_note text CHECK (resolution_note IS NULL OR char_length(resolution_note) <= 1000)
);

COMMENT ON TABLE public.task_impediments IS
  'Impedimentos das tarefas: por que a tarefa não avança. Escrita só por block_roadmap_item e resolve_roadmap_item_impediment.';
COMMENT ON COLUMN public.task_impediments.category IS
  'person: depende de outra pessoa · task: de outra tarefa · study: precisa estudar · external: cliente/terceiro · technical: problema técnico · other: outro.';

CREATE UNIQUE INDEX IF NOT EXISTS task_impediments_one_open_per_item
  ON public.task_impediments (roadmap_item_id) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS task_impediments_project_open_idx
  ON public.task_impediments (project_id) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS task_impediments_item_idx
  ON public.task_impediments (roadmap_item_id, created_at DESC);

ALTER TABLE public.task_impediments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members can view task impediments" ON public.task_impediments;
CREATE POLICY "Members can view task impediments"
ON public.task_impediments FOR SELECT TO authenticated
USING (public.can_access_roadmap_item(roadmap_item_id, auth.uid()));

GRANT SELECT ON public.task_impediments TO authenticated;

-- ============================================================
-- 3. Funções de impedir e resolver
--    SECURITY DEFINER para escrever na tabela (que o app não escreve direto). Cada uma
--    confere antes se quem chama pode acessar a tarefa. As regras de roadmap_items
--    (minutos ao concluir, quem pode concluir, dependência) continuam valendo, porque os
--    gatilhos usam auth.uid() de quem chamou.
-- ============================================================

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

-- _to_status: para onde a tarefa vai. Sem informar, volta para onde estava antes.
-- Ir direto para 'done' exige _actual_minutes (> 0), como qualquer conclusão.
CREATE OR REPLACE FUNCTION public.resolve_roadmap_item_impediment(
  _item_id uuid,
  _note text DEFAULT NULL,
  _to_status text DEFAULT NULL,
  _actual_minutes integer DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  imp public.task_impediments%ROWTYPE;
  target text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_access_roadmap_item(_item_id, auth.uid()) THEN
    RAISE EXCEPTION 'Você não tem acesso a esta tarefa.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO imp FROM public.task_impediments
   WHERE roadmap_item_id = _item_id AND resolved_at IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Esta tarefa não tem impedimento aberto.' USING ERRCODE = 'P0002';
  END IF;

  target := coalesce(_to_status, imp.previous_status);
  IF target NOT IN ('backlog', 'in_progress', 'testing', 'done') THEN
    RAISE EXCEPTION 'Destino inválido para a tarefa.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.task_impediments
     SET resolved_at = now(),
         resolved_by = auth.uid(),
         resolution_note = nullif(btrim(coalesce(_note, '')), '')
   WHERE id = imp.id;

  IF target = 'done' THEN
    UPDATE public.roadmap_items
       SET status = 'done', actual_minutes = _actual_minutes
     WHERE id = _item_id;
  ELSE
    UPDATE public.roadmap_items SET status = target WHERE id = _item_id;
  END IF;

  RETURN target;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_roadmap_item_impediment(uuid, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_roadmap_item_impediment(uuid, text, text, integer) TO authenticated;

-- ============================================================
-- 4. Guarda do status 'blocked'
--    O nome começa com "roadmap_item_impediment" para rodar antes dos outros gatilhos
--    BEFORE (ordem alfabética).
-- ============================================================

CREATE OR REPLACE FUNCTION public.guard_roadmap_item_impediment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'blocked'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'blocked')
     AND NOT EXISTS (
       SELECT 1 FROM public.task_impediments
        WHERE roadmap_item_id = NEW.id AND resolved_at IS NULL
     ) THEN
    RAISE EXCEPTION 'Para impedir uma tarefa, use "Sinalizar impedimento" e explique o motivo.'
      USING ERRCODE = '23514';
  END IF;

  -- Saiu de Impedida por outro caminho (ex.: endpoint de IA): fecha o impedimento aberto.
  IF TG_OP = 'UPDATE' AND OLD.status = 'blocked' AND NEW.status IS DISTINCT FROM 'blocked' THEN
    UPDATE public.task_impediments
       SET resolved_at = now(), resolved_by = auth.uid()
     WHERE roadmap_item_id = NEW.id AND resolved_at IS NULL;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_roadmap_item_impediment() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS roadmap_item_impediment_guard_trg ON public.roadmap_items;
CREATE TRIGGER roadmap_item_impediment_guard_trg
  BEFORE INSERT OR UPDATE ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_roadmap_item_impediment();

-- ============================================================
-- 5a. Rastreamento: impedir não conta como "começar" a tarefa.
--     Igual à Onda 1, trocando "status <> 'backlog'" por "status NOT IN ('backlog','blocked')".
-- ============================================================

CREATE OR REPLACE FUNCTION public.track_roadmap_item()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  sprint_start date;
  today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  -- Número dentro do projeto (trocar de projeto dá um número novo no projeto de destino)
  IF NEW.project_id IS NULL THEN
    NEW.task_number := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.project_id IS NOT DISTINCT FROM OLD.project_id AND OLD.task_number IS NOT NULL THEN
    NEW.task_number := OLD.task_number;
  ELSE
    INSERT INTO public.project_task_counters AS c (project_id, last_number)
    VALUES (NEW.project_id, 1)
    ON CONFLICT (project_id) DO UPDATE SET last_number = c.last_number + 1
    RETURNING c.last_number INTO NEW.task_number;
  END IF;

  -- Datas do fluxo
  IF TG_OP = 'INSERT' THEN
    NEW.status_changed_at := now();
    NEW.started_at := CASE WHEN NEW.status NOT IN ('backlog', 'blocked') THEN now() END;
    NEW.completed_at := CASE WHEN NEW.status = 'done' THEN now() END;
    NEW.carry_over_count := 0;
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.status_changed_at := now();
    NEW.started_at := coalesce(OLD.started_at, CASE WHEN NEW.status NOT IN ('backlog', 'blocked') THEN now() END);
    NEW.completed_at := CASE WHEN NEW.status = 'done' THEN now() END;
  ELSE
    NEW.status_changed_at := OLD.status_changed_at;
    NEW.started_at := OLD.started_at;
    NEW.completed_at := OLD.completed_at;
  END IF;

  -- Escopo: entrou na sprint depois do dia de início? (sobra de outra sprint não conta)
  IF NEW.sprint_id IS NULL THEN
    NEW.added_after_sprint_start := false;
  ELSIF TG_OP = 'INSERT' OR NEW.sprint_id IS DISTINCT FROM OLD.sprint_id THEN
    IF TG_OP = 'UPDATE' AND NEW.carry_over_count > OLD.carry_over_count THEN
      NEW.added_after_sprint_start := false;
    ELSE
      SELECT s.start_date INTO sprint_start FROM public.sprints s WHERE s.id = NEW.sprint_id;
      NEW.added_after_sprint_start := coalesce(today > sprint_start, false);
    END IF;
  ELSE
    NEW.added_after_sprint_start := OLD.added_after_sprint_start;
  END IF;

  RETURN NEW;
END;
$$;

-- ============================================================
-- 5b. Dependência: Impedida conta junto com "A fazer". Sair de qualquer um dos dois para
--     Fazendo/Testando/Concluído continua exigindo a dependência concluída; ir de
--     "A fazer" para Impedida é livre (dá para impedir uma tarefa que nem começou).
--     Resto igual à Onda 1.
-- ============================================================

CREATE OR REPLACE FUNCTION public.validate_roadmap_item_dependency()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
    dep_status text;
    dep_project uuid;
    has_cycle boolean;
BEGIN
    IF NEW.depends_on_task_id IS NOT NULL THEN
        IF NEW.depends_on_task_id = NEW.id THEN
            RAISE EXCEPTION 'Dependência inválida: uma tarefa não pode depender de si mesma.'
                USING ERRCODE = '23514';
        END IF;

        SELECT ri.status, ri.project_id
          INTO dep_status, dep_project
          FROM public.roadmap_items ri
         WHERE ri.id = NEW.depends_on_task_id;

        IF dep_status IS NULL THEN
            RAISE EXCEPTION 'Dependência inválida ou tarefa bloqueadora não encontrada.'
                USING ERRCODE = '23514';
        END IF;

        IF dep_project IS DISTINCT FROM NEW.project_id THEN
            RAISE EXCEPTION 'Dependência inválida: tarefas devem pertencer ao mesmo projeto.'
                USING ERRCODE = '23514';
        END IF;

        -- Detecção de ciclos via CTE recursiva
        WITH RECURSIVE chain AS (
            SELECT NEW.depends_on_task_id AS id, 1 AS depth
            UNION ALL
            SELECT ri.depends_on_task_id, c.depth + 1
              FROM public.roadmap_items ri
              JOIN chain c ON ri.id = c.id
             WHERE ri.depends_on_task_id IS NOT NULL
               AND c.depth < 100
        )
        SELECT EXISTS (SELECT 1 FROM chain WHERE chain.id = NEW.id) INTO has_cycle;

        IF has_cycle THEN
            RAISE EXCEPTION 'Dependência circular detectada entre tarefas.'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    -- Bloqueia transição de status se dependência não estiver concluída.
    IF TG_OP = 'UPDATE'
       AND NEW.status IS DISTINCT FROM OLD.status
       AND NEW.depends_on_task_id IS NOT NULL
       AND ((OLD.status IN ('backlog', 'blocked') AND NEW.status NOT IN ('backlog', 'blocked'))
            OR NEW.status = 'done') THEN

        SELECT ri.status INTO dep_status
          FROM public.roadmap_items ri
         WHERE ri.id = NEW.depends_on_task_id;

        IF dep_status IS DISTINCT FROM 'done' THEN
            RAISE EXCEPTION 'Dependência inválida ou tarefa bloqueadora não concluída.'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.validate_roadmap_item_dependency() FROM PUBLIC, anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
