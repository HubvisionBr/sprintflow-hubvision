-- RODAR SÓ DEPOIS que o site novo e a função dev-tasks-sync estiverem publicados: o site
-- antigo não pergunta nada ao enviar para teste, e o envio seria recusado.
--
-- Entrar em "Testando" passa a exigir as respostas do dev (qa_brief): o que foi feito, onde
-- testar, o passo a passo e o ponto de atenção (na volta de uma reprovação, o que foi
-- corrigido). Vale para todos, inclusive IA e n8n.
-- Quem já está em "Testando" não é afetado.
-- Pode rodar mais de uma vez.
-- Rollback em supabase/rollbacks/20270104000000_teste_respostas_obrigatorias_rollback.sql.

BEGIN;

CREATE OR REPLACE FUNCTION public.roadmap_item_qa_brief_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  -- O mesmo mínimo da tela (QA_ANSWER_MIN em src/lib/qa-brief.ts).
  min_chars constant integer := 10;
  last_key text := CASE WHEN NEW.qa_reject_count > 0 THEN 'fixed' ELSE 'attention' END;
  k text;
BEGIN
  IF NEW.status = 'testing' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'testing') THEN
    FOREACH k IN ARRAY ARRAY['what', 'where', 'steps', last_key] LOOP
      IF length(btrim(coalesce(NEW.qa_brief ->> k, ''))) < min_chars THEN
        RAISE EXCEPTION 'Responda as 4 perguntas do teste antes de enviar para o QA.' USING ERRCODE = '23514';
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.roadmap_item_qa_brief_guard() FROM PUBLIC, anon, authenticated;

-- "roadmap_item_testing_qb..." roda depois de roadmap_item_testing_qa_trg, que já zerou
-- qa_reject_count nas atividades novas.
DROP TRIGGER IF EXISTS roadmap_item_testing_qb_brief_trg ON public.roadmap_items;
CREATE TRIGGER roadmap_item_testing_qb_brief_trg
  BEFORE INSERT OR UPDATE OF status ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.roadmap_item_qa_brief_guard();

COMMIT;
