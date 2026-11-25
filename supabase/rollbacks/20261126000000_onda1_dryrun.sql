-- ENSAIO da migration 20261126000000_onda1_fundacao.sql — NÃO grava nada.
--
-- Roda exatamente os mesmos passos e, no fim, PROPOSITALMENTE dá um erro com o resumo do
-- resultado. O erro desfaz tudo (o SQL Editor roda o script inteiro numa transação só).
--
--   * Mensagem começando com "ENSAIO OK": tudo funcionou; leia o resumo. Nada foi gravado.
--   * Qualquer outro erro: a migration de verdade também falharia nesse ponto. Também
--     nada foi gravado.
--
-- Gerado a partir da migration; se ela mudar, gere de novo.
-- Durante os poucos segundos do ensaio, gravações em tarefas e projetos ficam esperando.
-- Precisa de Postgres 14 ou mais novo (CREATE OR REPLACE TRIGGER); se for mais antigo,
-- o ensaio para com erro de sintaxe e nada é gravado.

-- BEGIN explícito e nenhum COMMIT: mesmo que o editor rodasse comando a comando, nada
-- seria confirmado.
BEGIN;
-- ============================================================
-- 0. Colunas e contador
-- ============================================================

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS task_prefix text;

COMMENT ON COLUMN public.projects.task_prefix IS
  'Prefixo da chave das tarefas (ex.: PC em PC-12). Gerado do nome do projeto.';

ALTER TABLE public.roadmap_items
  ADD COLUMN IF NOT EXISTS task_number integer,
  ADD COLUMN IF NOT EXISTS started_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS status_changed_at timestamptz,
  ADD COLUMN IF NOT EXISTS carry_over_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS added_after_sprint_start boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.roadmap_items.task_number IS 'Número da tarefa dentro do projeto (a parte 12 de PC-12).';
COMMENT ON COLUMN public.roadmap_items.started_at IS 'Primeira vez que a tarefa saiu de "A fazer".';
COMMENT ON COLUMN public.roadmap_items.completed_at IS 'Quando chegou em "Concluído" pela última vez; vazio se reaberta.';
COMMENT ON COLUMN public.roadmap_items.status_changed_at IS 'Última troca de status. Base do aviso de tarefa parada.';
COMMENT ON COLUMN public.roadmap_items.carry_over_count IS 'Quantas vezes a tarefa sobrou aberta no encerramento de uma sprint.';
COMMENT ON COLUMN public.roadmap_items.added_after_sprint_start IS 'Entrou na sprint depois do dia de início (mudança de escopo).';

ALTER TABLE public.sprints
  ADD COLUMN IF NOT EXISTS start_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS close_snapshot jsonb;

COMMENT ON COLUMN public.sprints.start_snapshot IS 'Foto do compromisso no dia de início: tarefas e horas estimadas.';
COMMENT ON COLUMN public.sprints.close_snapshot IS 'Foto do encerramento: concluídas, abertas, horas e para onde foi o que sobrou.';

-- Último número usado em cada projeto. Tabela à parte (e não uma coluna em projects) para
-- criar tarefa não mexer no updated_at do projeto. Só o gatilho das tarefas escreve aqui.
CREATE TABLE IF NOT EXISTS public.project_task_counters (
  -- Sem chave estrangeira de propósito: excluir um projeto continua funcionando como hoje,
  -- e um contador que sobre é inofensivo (só guarda um número).
  project_id uuid PRIMARY KEY,
  last_number integer NOT NULL DEFAULT 0
);

COMMENT ON TABLE public.project_task_counters IS
  'Último número de tarefa usado por projeto. Só cresce: número de tarefa excluída não volta.';

ALTER TABLE public.project_task_counters ENABLE ROW LEVEL SECURITY;
-- Sem políticas de propósito: só as funções SECURITY DEFINER leem e escrevem.
REVOKE ALL ON public.project_task_counters FROM anon, authenticated;
GRANT ALL ON public.project_task_counters TO service_role;

-- ============================================================
-- 1. Prefixo do projeto
-- ============================================================

CREATE OR REPLACE FUNCTION public.make_task_prefix(_name text, _project_id uuid DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  clean text;
  words text[];
  base text;
  candidate text;
  n integer := 1;
BEGIN
  clean := translate(
    coalesce(_name, ''),
    'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
    'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN'
  );
  -- O que está entre parênteses é detalhe: "Régua de cobrança (V1)" → RC.
  clean := regexp_replace(clean, '\([^)]*\)', ' ', 'g');
  -- Palavras grudadas em CamelCase contam separadas: "HoraPoint" → HP, "SprintFlow" → SF.
  clean := upper(regexp_replace(clean, '([a-z])([A-Z])', '\1 \2', 'g'));
  -- Palavras, sem conectivos ("Portal de chamados" → PORTAL, CHAMADOS).
  SELECT array_agg(w ORDER BY ord) INTO words
    FROM regexp_split_to_table(trim(regexp_replace(clean, '[^A-Z0-9]+', ' ', 'g')), '\s+')
         WITH ORDINALITY AS t(w, ord)
   WHERE w <> '' AND w NOT IN ('DE', 'DA', 'DO', 'DAS', 'DOS', 'E', 'A', 'O', 'EM', 'PARA', 'THE', 'OF');

  IF words IS NULL THEN
    base := 'TF';
  ELSIF array_length(words, 1) = 1 THEN
    base := left(words[1], 3);
  ELSE
    SELECT string_agg(left(w, 1), '' ORDER BY ord) INTO base
      FROM unnest(words[1:4]) WITH ORDINALITY AS t(w, ord);
  END IF;

  IF base !~ '^[A-Z]' THEN base := 'P' || base; END IF;
  IF length(base) < 2 THEN base := base || 'X'; END IF;

  candidate := base;
  WHILE EXISTS (
    SELECT 1 FROM public.projects p
     WHERE p.task_prefix = candidate
       AND p.id IS DISTINCT FROM _project_id
  ) LOOP
    n := n + 1;
    candidate := base || n;
  END LOOP;
  RETURN candidate;
END;
$$;

-- Projeto novo ganha prefixo sozinho; prefixo alterado à mão é validado.
CREATE OR REPLACE FUNCTION public.set_project_task_prefix()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.task_prefix IS DISTINCT FROM OLD.task_prefix THEN
    IF NEW.task_prefix IS NULL OR btrim(NEW.task_prefix) = '' THEN
      NEW.task_prefix := public.make_task_prefix(NEW.name, NEW.id);
    ELSE
      NEW.task_prefix := upper(btrim(NEW.task_prefix));
      IF NEW.task_prefix !~ '^[A-Z][A-Z0-9]{1,5}$' THEN
        RAISE EXCEPTION 'O prefixo das tarefas precisa ter de 2 a 6 letras ou números, começando por letra.'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER projects_task_prefix_trg
  BEFORE INSERT OR UPDATE OF task_prefix ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.set_project_task_prefix();

-- ============================================================
-- 2. Preenchimento dos dados existentes. Os gatilhos das duas tabelas ficam desligados
--    durante estes UPDATEs: updated_at, histórico de atividades e validações de dados
--    antigos não são tocados. São religados logo em seguida, ainda nesta transação.
-- ============================================================

ALTER TABLE public.projects DISABLE TRIGGER USER;

DO $$
DECLARE
  p record;
BEGIN
  FOR p IN SELECT id, name FROM public.projects WHERE task_prefix IS NULL ORDER BY created_at, id LOOP
    UPDATE public.projects SET task_prefix = public.make_task_prefix(p.name, p.id) WHERE id = p.id;
  END LOOP;
END $$;

ALTER TABLE public.projects ENABLE TRIGGER USER;

ALTER TABLE public.roadmap_items DISABLE TRIGGER USER;

-- Número das tarefas existentes: na ordem de criação, por projeto.
WITH numbered AS (
  SELECT id, project_id, row_number() OVER (PARTITION BY project_id ORDER BY created_at, id) AS rn
    FROM public.roadmap_items
   WHERE project_id IS NOT NULL AND task_number IS NULL
),
base AS (
  SELECT project_id, coalesce(max(task_number), 0) AS top
    FROM public.roadmap_items
   WHERE project_id IS NOT NULL
   GROUP BY project_id
)
UPDATE public.roadmap_items r
   SET task_number = n.rn + coalesce(b.top, 0)
  FROM numbered n
  LEFT JOIN base b ON b.project_id = n.project_id
 WHERE r.id = n.id;

-- Datas do fluxo, a partir do histórico de atividades.
WITH acts AS (
  SELECT roadmap_item_id,
         min(created_at) FILTER (WHERE to_value IN ('in_progress', 'testing', 'done')) AS first_start,
         max(created_at) FILTER (WHERE to_value = 'done') AS last_done,
         max(created_at) AS last_change
    FROM public.roadmap_item_activity
   WHERE action IN ('created', 'status_change')
   GROUP BY roadmap_item_id
)
UPDATE public.roadmap_items r
   SET started_at = coalesce(r.started_at, a.first_start),
       completed_at = CASE WHEN r.status = 'done' THEN coalesce(r.completed_at, a.last_done, r.updated_at) END,
       status_changed_at = coalesce(r.status_changed_at, a.last_change, r.updated_at)
  FROM acts a
 WHERE a.roadmap_item_id = r.id;

-- Tarefas sem histórico: o melhor palpite é a última atualização.
UPDATE public.roadmap_items r
   SET status_changed_at = coalesce(r.status_changed_at, r.updated_at, r.created_at),
       completed_at = CASE WHEN r.status = 'done' THEN coalesce(r.completed_at, r.updated_at) END
 WHERE r.status_changed_at IS NULL;

ALTER TABLE public.roadmap_items ENABLE TRIGGER USER;

ALTER TABLE public.roadmap_items ALTER COLUMN status_changed_at SET DEFAULT now();
ALTER TABLE public.roadmap_items ALTER COLUMN status_changed_at SET NOT NULL;

-- Contador começa no maior número já usado em cada projeto.
INSERT INTO public.project_task_counters (project_id, last_number)
SELECT p.id, coalesce(max(r.task_number), 0)
  FROM public.projects p
  LEFT JOIN public.roadmap_items r ON r.project_id = p.id
 GROUP BY p.id
ON CONFLICT (project_id) DO UPDATE
  SET last_number = greatest(public.project_task_counters.last_number, EXCLUDED.last_number);

CREATE UNIQUE INDEX IF NOT EXISTS projects_task_prefix_key ON public.projects (task_prefix);
CREATE UNIQUE INDEX IF NOT EXISTS roadmap_items_project_number_key
  ON public.roadmap_items (project_id, task_number) WHERE project_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS roadmap_items_open_status_changed_idx
  ON public.roadmap_items (status_changed_at) WHERE status IN ('in_progress', 'testing');

-- ============================================================
-- 3. Gatilho de rastreamento das tarefas: número, datas do fluxo e escopo da sprint.
--    SECURITY DEFINER porque escreve no contador, que ninguém mais acessa.
--    O cliente não consegue escrever essas colunas: o gatilho sempre as recalcula.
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
    NEW.started_at := CASE WHEN NEW.status <> 'backlog' THEN now() END;
    NEW.completed_at := CASE WHEN NEW.status = 'done' THEN now() END;
    NEW.carry_over_count := 0;
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.status_changed_at := now();
    NEW.started_at := coalesce(OLD.started_at, CASE WHEN NEW.status <> 'backlog' THEN now() END);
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

REVOKE ALL ON FUNCTION public.track_roadmap_item() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER track_roadmap_item_trg
  BEFORE INSERT OR UPDATE ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.track_roadmap_item();

-- ============================================================
-- 4. Regras de conclusão no banco (mudança de comportamento)
--    validate_roadmap_item: mantém tudo que já fazia e passa a exigir que quem conclui
--      seja o criador, o responsável, o dono do projeto/sprint ou admin (a mesma regra que
--      a tela já aplica). Sem usuário logado (endpoint de IA / service_role) não se aplica.
--    validate_roadmap_item_dependency: parte da versão que está no banco (mensagens com
--      acento, conferida pelo precheck em 26/11/2026) e passa a barrar também a conclusão
--      (não só a saída de "A fazer") enquanto a dependência não estiver concluída.
-- ============================================================

CREATE OR REPLACE FUNCTION public.can_complete_roadmap_item(
  _user uuid, _creator uuid, _assignee uuid, _project uuid, _sprint uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _user = _creator
      OR _user = _assignee
      OR public.has_role(_user, 'admin')
      OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = _project AND p.user_id = _user)
      OR EXISTS (SELECT 1 FROM public.sprints s WHERE s.id = _sprint AND s.user_id = _user);
$$;

REVOKE ALL ON FUNCTION public.can_complete_roadmap_item(uuid, uuid, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_complete_roadmap_item(uuid, uuid, uuid, uuid, uuid) TO authenticated, service_role;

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
        -- Exige horas gastas ao concluir (vale para todos, inclusive IA e n8n)
        IF NEW.actual_hours IS NULL OR NEW.actual_hours <= 0 THEN
            RAISE EXCEPTION 'Informe quantas horas foram gastas para concluir a tarefa.'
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
    -- Onda 1: além de sair de "A fazer", concluir também exige a dependência concluída.
    IF TG_OP = 'UPDATE'
       AND NEW.status IS DISTINCT FROM OLD.status
       AND NEW.depends_on_task_id IS NOT NULL
       AND ((OLD.status = 'backlog' AND NEW.status <> 'backlog') OR NEW.status = 'done') THEN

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

-- ============================================================
-- 5. Sprint: foto do início e encerramento guiado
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
    'task_ids', coalesce(jsonb_agg(id), '[]'::jsonb)
  )
  FROM public.roadmap_items
  WHERE sprint_id = _sprint_id;
$$;

-- Roda todo dia à 00:05 de Brasília: fotografa o compromisso das sprints que começaram.
-- "taken_late": a foto foi tirada depois do primeiro dia (ex.: sprints que já estavam
-- rodando quando esta migration entrou) e não representa o compromisso original.
CREATE OR REPLACE FUNCTION public.snapshot_started_sprints()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  n integer;
  today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  UPDATE public.sprints s
     SET start_snapshot = public.sprint_scope_snapshot(s.id)
                          || jsonb_build_object('taken_late', s.start_date < today - 1)
   WHERE s.start_snapshot IS NULL
     AND s.status <> 'completed'
     AND s.start_date < today;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION public.snapshot_started_sprints() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  PERFORM cron.unschedule('sprint-start-snapshot');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule('sprint-start-snapshot', '5 3 * * *', 'SELECT public.snapshot_started_sprints();');

-- Encerrar sprint. _destination: 'next' (outra sprint aberta do projeto), 'backlog'
-- (sem sprint) ou 'keep' (fica na sprint encerrada). Roda com as permissões de quem
-- chama: só funciona para quem já pode editar a sprint e as tarefas.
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
           'estimated_hours', coalesce(sum(estimated_hours), 0),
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


-- ===== Resumo do ensaio (e desfaz tudo) =====
DO $$
DECLARE
  prefixes text;
  touched text;
  stale text;
  snaps text;
BEGIN
  SELECT string_agg(
           format('%s  %s  (%s tarefas, %s a %s)', x.task_prefix, x.name, x.n,
                  coalesce(x.first_n::text, '-'), coalesce(x.last_n::text, '-')),
           E'\n' ORDER BY x.created_at)
    INTO prefixes
    FROM (
      SELECT p.task_prefix, p.name, p.created_at,
             count(r.id) AS n, min(r.task_number) AS first_n, max(r.task_number) AS last_n
        FROM public.projects p
        LEFT JOIN public.roadmap_items r ON r.project_id = p.id
       GROUP BY p.id, p.task_prefix, p.name, p.created_at
    ) x;

  -- now() é o instante desta transação: os dois números têm que ser 0.
  SELECT format('updated_at alterado: %s tarefas, %s projetos (esperado 0 e 0)',
                (SELECT count(*) FROM public.roadmap_items WHERE updated_at = now()),
                (SELECT count(*) FROM public.projects WHERE updated_at = now()))
    INTO touched;

  SELECT format('Paradas há 3+ dias: %s. %s', count(*),
                coalesce(string_agg(format('%s-%s (%s dias)', p.task_prefix, r.task_number,
                                           now()::date - r.status_changed_at::date), ', '), ''))
    INTO stale
    FROM public.roadmap_items r JOIN public.projects p ON p.id = r.project_id
   WHERE r.status IN ('in_progress', 'testing') AND r.status_changed_at < now() - interval '3 days';

  SELECT format('Com início e conclusão preenchidos: %s de %s concluídas',
                count(*) FILTER (WHERE started_at IS NOT NULL AND status = 'done'),
                count(*) FILTER (WHERE status = 'done'))
    INTO snaps
    FROM public.roadmap_items;

  RAISE EXCEPTION E'ENSAIO OK — nada foi gravado.\n\n%\n%\n%\n\nPrefixos:\n%', touched, stale, snaps, prefixes;
END $$;
