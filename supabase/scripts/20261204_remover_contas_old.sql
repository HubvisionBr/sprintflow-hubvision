-- Remove as contas antigas "old_..." e a conta diego@hubvision.com.br (banco e login).
-- Rodar UMA vez no SQL Editor do Supabase (tudo ou nada: se algo falhar, nada muda).
--
-- Cuidado que este script resolve: no banco, apagar uma conta apaga junto o que ela CRIOU
-- (tarefas, sprints, projetos, anexos). Por isso, antes de apagar, tudo o que cada conta antiga
-- criou ou tem passa para a conta nova:
--   old_jeanricardo147@gmail.com   -> jeanricardo147@gmail.com
--   old_pedrosddutra@gmail.com     -> pedrosddutra@gmail.com (Pedro Calazans)
--   old_lucassivini01@gmail.com    -> lucassivini01@gmail.com
--   old_pedrolimab26@gmail.com     -> pedrolimab26@gmail.com
--   old_alcione.cabral@gmail.com   -> alcione.cabral@gmail.com
--   old_raphael@hubvision.com.br   -> raphael@hubvision.com.br
--   old_diego@hubvision.com.br     -> pedrosddutra@gmail.com (Pedro Calazans assume tudo,
--                                     inclusive o projeto "HoraPoint - Triagem")
-- Só apagadas, sem passar nada (decisão do usuário):
--   old_lucas@hubvision.com.br     (só participava de 2 projetos)
--   diego@hubvision.com.br         (1 comentário, apagado junto)

BEGIN;

CREATE TEMP TABLE _troca (antigo uuid, novo uuid, antigo_email text, novo_email text) ON COMMIT DROP;

INSERT INTO _troca (antigo_email, novo_email) VALUES
  ('old_jeanricardo147@gmail.com', 'jeanricardo147@gmail.com'),
  ('old_pedrosddutra@gmail.com',   'pedrosddutra@gmail.com'),
  ('old_lucassivini01@gmail.com',  'lucassivini01@gmail.com'),
  ('old_pedrolimab26@gmail.com',   'pedrolimab26@gmail.com'),
  ('old_alcione.cabral@gmail.com', 'alcione.cabral@gmail.com'),
  ('old_raphael@hubvision.com.br', 'raphael@hubvision.com.br'),
  ('old_diego@hubvision.com.br',   'pedrosddutra@gmail.com'),
  ('old_lucas@hubvision.com.br',   NULL),
  ('diego@hubvision.com.br',       NULL);

UPDATE _troca t SET antigo = u.id FROM auth.users u WHERE lower(u.email) = lower(t.antigo_email);
UPDATE _troca t SET novo   = u.id FROM auth.users u WHERE lower(u.email) = lower(t.novo_email);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM _troca WHERE antigo IS NULL) THEN
    RAISE EXCEPTION 'Conta antiga não encontrada: %. Nada foi alterado.',
      (SELECT string_agg(antigo_email, ', ') FROM _troca WHERE antigo IS NULL);
  END IF;
  IF EXISTS (SELECT 1 FROM _troca WHERE novo_email IS NOT NULL AND novo IS NULL) THEN
    RAISE EXCEPTION 'Conta nova não encontrada: %. Nada foi alterado.',
      (SELECT string_agg(novo_email, ', ') FROM _troca WHERE novo_email IS NOT NULL AND novo IS NULL);
  END IF;
END $$;

-- 1. Passa para a conta nova TODA coluna uuid do schema public que guarda o id da conta antiga
--    (criador, responsável, autor, membro...), achada pelo próprio banco — inclusive colunas sem
--    ligação formal, como projects.user_id. Se a conta nova já tem a mesma linha (ex.: já
--    participa do mesmo projeto), a linha repetida da antiga é descartada.
DROP TABLE IF EXISTS _relatorio;
CREATE TEMP TABLE _relatorio (tabela text, coluna text, passadas int, repetidas int);

DO $$
DECLARE
  fk record;
  tr record;
  r record;
  n_ok int;
  n_dup int;
BEGIN
  PERFORM set_config('sprintflow.reason', 'Contas antigas unificadas na conta nova da mesma pessoa.', true);
  FOR fk IN
    SELECT format('public.%I', c.table_name)::regclass AS tabela, c.column_name AS coluna
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
     WHERE c.table_schema = 'public'
       AND c.data_type = 'uuid'
       AND NOT (c.table_name = 'profiles' AND c.column_name = 'id')
       -- Permissões (Admin/usuário) NÃO passam: a conta nova fica com as dela.
       AND c.table_name <> 'user_roles'
     ORDER BY c.table_name, c.column_name
  LOOP
    n_ok := 0; n_dup := 0;
    FOR tr IN SELECT antigo, novo FROM _troca WHERE novo IS NOT NULL LOOP
      FOR r IN EXECUTE format('SELECT ctid FROM %s WHERE %I = $1', fk.tabela, fk.coluna) USING tr.antigo LOOP
        BEGIN
          EXECUTE format('UPDATE %s SET %I = $1 WHERE ctid = $2', fk.tabela, fk.coluna) USING tr.novo, r.ctid;
          n_ok := n_ok + 1;
        EXCEPTION WHEN unique_violation THEN
          EXECUTE format('DELETE FROM %s WHERE ctid = $1', fk.tabela) USING r.ctid;
          n_dup := n_dup + 1;
        END;
      END LOOP;
    END LOOP;
    IF n_ok + n_dup > 0 THEN
      INSERT INTO _relatorio VALUES (fk.tabela::text, fk.coluna, n_ok, n_dup);
    END IF;
  END LOOP;
  PERFORM set_config('sprintflow.reason', '', true);
END $$;

-- 2. Trava: as contas que passaram tudo não podem ter mais nenhuma tarefa, sprint ou projeto.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.roadmap_items r JOIN _troca t ON t.antigo = r.user_id WHERE t.novo IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.sprints s JOIN _troca t ON t.antigo = s.user_id WHERE t.novo IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.projects p JOIN _troca t ON t.antigo = p.user_id WHERE t.novo IS NOT NULL) THEN
    RAISE EXCEPTION 'Ainda há tarefas, sprints ou projetos nas contas antigas. Nada foi alterado.';
  END IF;
  -- As só apagadas não podem ter criado tarefa, sprint ou projeto (seriam apagados junto).
  IF EXISTS (SELECT 1 FROM public.roadmap_items r JOIN _troca t ON t.antigo = r.user_id WHERE t.novo IS NULL)
     OR EXISTS (SELECT 1 FROM public.sprints s JOIN _troca t ON t.antigo = s.user_id WHERE t.novo IS NULL)
     OR EXISTS (SELECT 1 FROM public.projects p JOIN _troca t ON t.antigo = p.user_id WHERE t.novo IS NULL) THEN
    RAISE EXCEPTION 'Uma conta que seria só apagada criou tarefas, sprints ou projetos. Nada foi alterado.';
  END IF;
END $$;

-- 3. Apaga as contas (login + perfil; o resto que sobrar delas vai junto).
DELETE FROM auth.users WHERE id IN (SELECT antigo FROM _troca);

COMMIT;

-- Resultado: o que passou para as contas novas, tabela por tabela, e quantas contas
-- "old_"/diego@ sobraram (tem que ser 0).
SELECT r.tabela, r.coluna, r.passadas, r.repetidas,
       (SELECT count(*) FROM public.profiles
         WHERE email ILIKE 'old\_%' OR lower(email) = 'diego@hubvision.com.br') AS contas_que_sobraram
  FROM _relatorio r
 ORDER BY r.tabela, r.coluna;
