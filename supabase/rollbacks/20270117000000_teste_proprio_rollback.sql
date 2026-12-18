-- Desfaz 20270117000000_teste_proprio.sql: volta as funções como estavam e tira a coluna test_mode.
-- O que estiver em teste próprio em Testando volta para a fila do QA.
BEGIN;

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

SELECT pg_temp.sf_swap('list_qa_tasks()',
$t$WHERE (t.status = 'testing' AND t.test_mode = 'qa')$t$,
$t$WHERE t.status = 'testing'$t$);

SELECT pg_temp.sf_swap('list_bugs()',
$t$t.status, t.test_mode, t.priority, t.task_type,$t$,
$t$t.status, t.priority, t.task_type,$t$);

SELECT pg_temp.sf_swap('notify_qa_transition()',
$t$  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'testing' AND NEW.status = 'done' AND OLD.test_mode = 'qa' THEN$t$,
$t$  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'testing' AND NEW.status = 'done' THEN$t$);

SELECT pg_temp.sf_swap('notify_qa_transition()',
$t$  IF NEW.status = 'testing' AND NEW.test_mode = 'qa'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'testing' OR OLD.test_mode IS DISTINCT FROM 'qa') THEN$t$,
$t$  IF NEW.status = 'testing' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'testing') THEN$t$);

SELECT pg_temp.sf_swap('roadmap_item_qa_brief_guard()',
$t$  IF NEW.status = 'testing' AND NEW.test_mode = 'qa'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'testing' OR OLD.test_mode IS DISTINCT FROM 'qa') THEN$t$,
$t$  IF NEW.status = 'testing' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'testing') THEN$t$);

SELECT pg_temp.sf_swap('roadmap_item_qa_guard()',
$t$  ELSIF NEW.test_mode = 'self' THEN
    NEW.qa_state := NULL;
  ELSIF NEW.qa_state IS NULL AND NEW.test_mode = 'qa' THEN$t$,
$t$  ELSIF NEW.qa_state IS NULL THEN$t$);

SELECT pg_temp.sf_swap('roadmap_item_qa_guard()',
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
      IF NOT qa_action AND me IS NOT NULL AND OLD.test_mode IS DISTINCT FROM 'self' THEN$t$,
$t$      IF NOT (qa_action OR me IS NULL OR public.has_role(me, 'admin') OR public.is_qa(me)) THEN
        RAISE EXCEPTION 'Só o QA ou um Admin aprova atividades em teste.' USING ERRCODE = '42501';
      END IF;
      -- Aprovou arrastando no quadro (Admin/QA): registra a aprovação do mesmo jeito.
      IF NOT qa_action AND me IS NOT NULL THEN$t$);

SELECT pg_temp.sf_swap('roadmap_item_qa_guard()',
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
    NEW.qa_entered_at := CASE WHEN NEW.test_mode = 'self' THEN NULL ELSE now() END;$t$,
$t$  -- Entrou em "Testando": vai para a fila do QA.
  IF NEW.status = 'testing' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'testing') THEN
    NEW.qa_state := 'waiting';
    NEW.qa_entered_at := now();$t$);

DROP TRIGGER IF EXISTS roadmap_item_testing_qb_brief_trg ON public.roadmap_items;
CREATE TRIGGER roadmap_item_testing_qb_brief_trg
  BEFORE INSERT OR UPDATE OF status ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.roadmap_item_qa_brief_guard();

DROP TRIGGER IF EXISTS roadmap_item_qa_notify_trg ON public.roadmap_items;
CREATE TRIGGER roadmap_item_qa_notify_trg
  AFTER INSERT OR UPDATE OF status ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.notify_qa_transition();

UPDATE public.roadmap_items SET qa_state = 'waiting', qa_entered_at = now() WHERE status = 'testing' AND qa_state IS NULL;

ALTER TABLE public.roadmap_items DROP COLUMN IF EXISTS test_mode;

COMMIT;

NOTIFY pgrst, 'reload schema';
