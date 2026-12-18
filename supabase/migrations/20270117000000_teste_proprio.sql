-- Teste próprio: ao mandar uma atividade para "Testando", a pessoa escolhe quem vai testar.
--   1. roadmap_items.test_mode: 'qa' (vai para a fila do QA, como sempre) ou 'self' (a própria
--      pessoa testa). Fora de Testando e Concluído volta sozinho para 'qa'; em Concluído guarda
--      como foi testada. A IA e o n8n (sem usuário logado) sempre mandam para o QA.
--   2. roadmap_item_qa_guard: no teste próprio a atividade não entra na fila do QA, e quem pode
--      concluir a atividade (criador, responsável, dono do projeto ou da sprint, Admin) conclui
--      sozinho. Dentro de Testando só dá para passar do teste próprio para o QA, nunca o contrário;
--      ao passar, ela entra na fila do QA naquela hora.
--   3. roadmap_item_qa_brief_guard: as 4 perguntas só são obrigatórias para ir ao QA (também ao
--      passar do teste próprio para o QA).
--   4. notify_qa_transition: o QA só é avisado do que é dele; "Aprovada no teste" só sai na
--      aprovação do QA.
--   5. list_bugs: traz test_mode.
--   6. list_qa_tasks: o teste próprio não aparece no quadro do QA.
-- Só troca trechos das funções; o resto fica como está no banco.
-- Pode rodar antes do site e mais de uma vez: sem o site novo tudo continua indo para o QA.
-- Rollback: supabase/rollbacks/20270117000000_teste_proprio_rollback.sql
BEGIN;

ALTER TABLE public.roadmap_items
  ADD COLUMN IF NOT EXISTS test_mode text NOT NULL DEFAULT 'qa';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'roadmap_items_test_mode_check') THEN
    ALTER TABLE public.roadmap_items
      ADD CONSTRAINT roadmap_items_test_mode_check CHECK (test_mode IN ('qa', 'self'));
  END IF;
END;
$$;

COMMENT ON COLUMN public.roadmap_items.test_mode IS
  'Quem testa em "Testando": qa (fila do QA) ou self (a própria pessoa). Fora de Testando/Concluído é sempre qa.';

CREATE OR REPLACE FUNCTION pg_temp.sf_swap(_fn text, _from text, _to text) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE
  def text := replace(pg_get_functiondef(('public.' || _fn)::regprocedure), E'\r', '');
  a text := replace(_from, E'\r', '');
  b text := replace(_to, E'\r', '');
BEGIN
  IF position(a IN def) = 0 AND position(b IN def) > 0 THEN
    RETURN;
  END IF;
  IF (length(def) - length(replace(def, a, ''))) / length(a) <> 1 THEN
    RAISE EXCEPTION '% mudou: não achei o trecho "%".', _fn, a;
  END IF;
  EXECUTE replace(def, a, b);
END;
$f$;

-- 2a. Acerta test_mode e entra na fila só quando é para o QA.
SELECT pg_temp.sf_swap('roadmap_item_qa_guard()',
$t$  -- Entrou em "Testando": vai para a fila do QA.
  IF NEW.status = 'testing' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'testing') THEN
    NEW.qa_state := 'waiting';
    NEW.qa_entered_at := now();$t$,
$t$  -- Teste próprio (20270117000000_teste_proprio.sql).
  IF NEW.status NOT IN ('testing', 'done') THEN
    NEW.test_mode := 'qa';
  ELSIF NEW.status = 'done' THEN
    -- Concluído guarda como foi testada em Testando; não é a pessoa que escolhe.
    NEW.test_mode := CASE WHEN TG_OP = 'UPDATE' AND OLD.status IN ('testing', 'done') THEN OLD.test_mode ELSE 'qa' END;
  ELSIF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'testing' THEN
    -- IA e n8n sempre mandam para o QA.
    IF me IS NULL THEN
      NEW.test_mode := 'qa';
    END IF;
  ELSIF NEW.test_mode IS DISTINCT FROM OLD.test_mode THEN
    IF OLD.test_mode = 'qa' THEN
      -- Do QA de volta para o teste próprio, não.
      NEW.test_mode := 'qa';
    ELSE
      -- Passou do teste próprio para o QA: entra na fila agora.
      NEW.qa_state := 'waiting';
      NEW.qa_entered_at := now();
      NEW.qa_started_at := NULL;
      NEW.qa_tester_id := NULL;
    END IF;
  END IF;

  -- Entrou em "Testando": vai para a fila do QA (no teste próprio, não).
  IF NEW.status = 'testing' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'testing') THEN
    NEW.qa_state := CASE WHEN NEW.test_mode = 'self' THEN NULL ELSE 'waiting' END;
    NEW.qa_entered_at := CASE WHEN NEW.test_mode = 'self' THEN NULL ELSE now() END;$t$);

-- 2b. Quem conclui o teste próprio.
SELECT pg_temp.sf_swap('roadmap_item_qa_guard()',
$t$      IF NOT (qa_action OR me IS NULL OR public.has_role(me, 'admin') OR public.is_qa(me)) THEN
        RAISE EXCEPTION 'Só o QA ou um Admin aprova atividades em teste.' USING ERRCODE = '42501';
      END IF;
      -- Aprovou arrastando no quadro (Admin/QA): registra a aprovação do mesmo jeito.
      IF NOT qa_action AND me IS NOT NULL THEN$t$,
$t$      IF OLD.test_mode = 'self' THEN
        -- Teste próprio: conclui quem pode concluir a atividade (validate_roadmap_item não
        -- confere isso vindo de Testando).
        IF me IS NOT NULL AND NOT qa_action
           AND NOT public.can_complete_roadmap_item(me, NEW.user_id, NEW.assignee_id, NEW.project_id, NEW.sprint_id) THEN
          RAISE EXCEPTION 'Só o criador, o responsável, o dono do projeto ou da sprint, ou um admin pode concluir esta tarefa.'
            USING ERRCODE = '42501';
        END IF;
      ELSIF NOT (qa_action OR me IS NULL OR public.has_role(me, 'admin') OR public.is_qa(me)) THEN
        RAISE EXCEPTION 'Só o QA ou um Admin aprova atividades em teste.' USING ERRCODE = '42501';
      END IF;
      -- Aprovou arrastando no quadro (Admin/QA): registra a aprovação do mesmo jeito.
      -- Teste próprio não é aprovação do QA.
      IF NOT qa_action AND me IS NOT NULL AND OLD.test_mode IS DISTINCT FROM 'self' THEN$t$);

-- 2c. Teste próprio nunca fica na fila do QA.
SELECT pg_temp.sf_swap('roadmap_item_qa_guard()',
$t$  ELSIF NEW.qa_state IS NULL THEN$t$,
$t$  ELSIF NEW.test_mode = 'self' THEN
    NEW.qa_state := NULL;
  ELSIF NEW.qa_state IS NULL AND NEW.test_mode = 'qa' THEN$t$);

-- 3. As 4 perguntas só para ir ao QA.
SELECT pg_temp.sf_swap('roadmap_item_qa_brief_guard()',
$t$  IF NEW.status = 'testing' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'testing') THEN$t$,
$t$  IF NEW.status = 'testing' AND NEW.test_mode = 'qa'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'testing' OR OLD.test_mode IS DISTINCT FROM 'qa') THEN$t$);

DROP TRIGGER IF EXISTS roadmap_item_testing_qb_brief_trg ON public.roadmap_items;
CREATE TRIGGER roadmap_item_testing_qb_brief_trg
  BEFORE INSERT OR UPDATE OF status, test_mode ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.roadmap_item_qa_brief_guard();

-- 4. Avisos do QA.
SELECT pg_temp.sf_swap('notify_qa_transition()',
$t$  IF NEW.status = 'testing' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'testing') THEN$t$,
$t$  IF NEW.status = 'testing' AND NEW.test_mode = 'qa'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'testing' OR OLD.test_mode IS DISTINCT FROM 'qa') THEN$t$);

SELECT pg_temp.sf_swap('notify_qa_transition()',
$t$  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'testing' AND NEW.status = 'done' THEN$t$,
$t$  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'testing' AND NEW.status = 'done' AND OLD.test_mode = 'qa' THEN$t$);

DROP TRIGGER IF EXISTS roadmap_item_qa_notify_trg ON public.roadmap_items;
CREATE TRIGGER roadmap_item_qa_notify_trg
  AFTER INSERT OR UPDATE OF status, test_mode ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.notify_qa_transition();

-- 5. Quadro de Bugs: traz quem testa, para o selo e para o dev concluir o próprio teste.
SELECT pg_temp.sf_swap('list_bugs()',
$t$t.status, t.priority, t.task_type,$t$,
$t$t.status, t.test_mode, t.priority, t.task_type,$t$);

-- 6. Quadro do QA.
SELECT pg_temp.sf_swap('list_qa_tasks()',
$t$WHERE t.status = 'testing'$t$,
$t$WHERE (t.status = 'testing' AND t.test_mode = 'qa')$t$);

COMMIT;

NOTIFY pgrst, 'reload schema';
