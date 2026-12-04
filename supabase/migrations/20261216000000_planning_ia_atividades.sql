-- Planning: a IA lê a transcrição e sugere as atividades (Etapa 3A).
--
--   1. ai_settings ganha a parte "Montar as atividades": fornecedor (same = o mesmo da
--      transcrição, openai, google, anthropic ou openai_compatible), modelo, endereço e
--      uma chave própria opcional no cofre (ai_plan_api_key). Sem chave própria, usa a da
--      transcrição quando o fornecedor é o mesmo.
--   2. planning_drafts ganha a origem (manual | ai), a revisão (pending | confirmed), o
--      trecho e o horário da conversa (ai_evidence, ai_timestamp), uma observação da IA
--      (ai_note, ex.: "Responsável citado: Pedrinho") e o trabalho que gerou (ai_job_id).
--      Sugestão da IA começa "a revisar" e precisa ser confirmada (ou editada) antes de
--      finalizar.
--   3. planning_ai_jobs / planning_ai_blocks: a leitura da reunião em blocos (~30 min de
--      conversa cada), feita pela edge function planning-ai a cada minuto (pg_cron). No
--      fim ela junta tudo, tira repetidas e grava as sugestões, trocando as sugestões da
--      IA ainda não revisadas (as confirmadas e editadas ficam).
--   4. finalize_planning recusa sugestão da IA ainda a revisar.
--
-- Depende de 20261215000000_planning_responsavel_livre.sql e 20261214000000_planning_gravacao.sql.
-- Rollback em supabase/rollbacks/20261216000000_planning_ia_atividades_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Configuração "Montar as atividades"
-- ============================================================

ALTER TABLE public.ai_settings
  ADD COLUMN IF NOT EXISTS plan_provider text NOT NULL DEFAULT 'same',
  ADD COLUMN IF NOT EXISTS plan_model text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS plan_base_url text,
  ADD COLUMN IF NOT EXISTS plan_key_hint text;

ALTER TABLE public.ai_settings DROP CONSTRAINT IF EXISTS ai_settings_plan_provider_check;
ALTER TABLE public.ai_settings ADD CONSTRAINT ai_settings_plan_provider_check
  CHECK (plan_provider IN ('same', 'openai', 'google', 'anthropic', 'openai_compatible'));

GRANT UPDATE (plan_provider, plan_model, plan_base_url) ON public.ai_settings TO authenticated;

CREATE OR REPLACE FUNCTION public.set_ai_plan_key(_key text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  k text := btrim(coalesce(_key, ''));
  sid uuid;
  hint text;
BEGIN
  PERFORM public.assert_admin();
  SELECT id INTO sid FROM vault.secrets WHERE name = 'ai_plan_api_key';
  IF k = '' THEN
    IF sid IS NOT NULL THEN
      DELETE FROM vault.secrets WHERE id = sid;
    END IF;
    UPDATE public.ai_settings SET plan_key_hint = NULL WHERE id;
    RETURN NULL;
  END IF;
  IF char_length(k) < 8 THEN
    RAISE EXCEPTION 'Essa chave parece curta demais.' USING ERRCODE = '23514';
  END IF;
  IF sid IS NULL THEN
    PERFORM vault.create_secret(k, 'ai_plan_api_key', 'Chave da IA que monta as atividades (Planning semanal)');
  ELSE
    PERFORM vault.update_secret(sid, k);
  END IF;
  hint := '••••' || right(k, 4);
  UPDATE public.ai_settings SET plan_key_hint = hint WHERE id;
  RETURN hint;
END;
$$;

REVOKE ALL ON FUNCTION public.set_ai_plan_key(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_ai_plan_key(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.ai_plan_key()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'ai_plan_api_key' LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.ai_plan_key() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_plan_key() TO service_role;

-- ============================================================
-- 2. Sugestões da IA nos rascunhos
-- ============================================================

ALTER TABLE public.planning_drafts
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS review_status text,
  ADD COLUMN IF NOT EXISTS ai_evidence text,
  ADD COLUMN IF NOT EXISTS ai_timestamp text,
  ADD COLUMN IF NOT EXISTS ai_note text,
  ADD COLUMN IF NOT EXISTS ai_job_id uuid;

ALTER TABLE public.planning_drafts DROP CONSTRAINT IF EXISTS planning_drafts_source_check;
ALTER TABLE public.planning_drafts ADD CONSTRAINT planning_drafts_source_check CHECK (source IN ('manual', 'ai'));
ALTER TABLE public.planning_drafts DROP CONSTRAINT IF EXISTS planning_drafts_review_check;
ALTER TABLE public.planning_drafts ADD CONSTRAINT planning_drafts_review_check
  CHECK (review_status IS NULL OR review_status IN ('pending', 'confirmed'));

COMMENT ON COLUMN public.planning_drafts.review_status IS
  'Sugestão da IA: pending (a revisar) ou confirmed. Manual: NULL.';

-- ============================================================
-- 3. Leitura da reunião em blocos
-- ============================================================

CREATE TABLE IF NOT EXISTS public.planning_ai_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  planning_id uuid NOT NULL REFERENCES public.weekly_plannings(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'merging', 'done', 'error')),
  blocks_total integer NOT NULL DEFAULT 0,
  suggestions integer,
  replaced integer,
  provider text,
  model text,
  error text,
  attempts integer NOT NULL DEFAULT 0,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

COMMENT ON TABLE public.planning_ai_jobs IS
  'Pedido para a IA sugerir as atividades de um planning a partir da transcrição. Só Admin.';

CREATE INDEX IF NOT EXISTS planning_ai_jobs_planning_idx ON public.planning_ai_jobs (planning_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.planning_ai_blocks (
  job_id uuid NOT NULL REFERENCES public.planning_ai_jobs(id) ON DELETE CASCADE,
  idx integer NOT NULL CHECK (idx >= 0),
  content text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'done', 'error')),
  attempts integer NOT NULL DEFAULT 0,
  result jsonb,
  error text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (job_id, idx)
);

ALTER TABLE public.planning_ai_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planning_ai_blocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read ai jobs" ON public.planning_ai_jobs;
CREATE POLICY "Admins read ai jobs" ON public.planning_ai_jobs FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins read ai blocks" ON public.planning_ai_blocks;
CREATE POLICY "Admins read ai blocks" ON public.planning_ai_blocks FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

-- O app só lê: quem cria e mexe é a edge function (service_role).
REVOKE ALL ON public.planning_ai_jobs FROM authenticated, anon;
REVOKE ALL ON public.planning_ai_blocks FROM authenticated, anon;
GRANT SELECT ON public.planning_ai_jobs TO authenticated;
GRANT SELECT (job_id, idx, status, attempts, error, updated_at) ON public.planning_ai_blocks TO authenticated;
GRANT ALL ON public.planning_ai_jobs TO service_role;
GRANT ALL ON public.planning_ai_blocks TO service_role;

-- Pega um bloco da fila sem dois processos pegarem o mesmo. Bloco "processando" há mais de
-- 5 minutos (função caiu) volta; com erro, tenta até 3 vezes.
CREATE OR REPLACE FUNCTION public.claim_ai_block()
RETURNS SETOF public.planning_ai_blocks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.planning_ai_blocks b
     SET status = 'processing', attempts = b.attempts + 1, updated_at = now(), error = NULL
   WHERE (b.job_id, b.idx) IN (
     SELECT q.job_id, q.idx
       FROM public.planning_ai_blocks q
       JOIN public.planning_ai_jobs j ON j.id = q.job_id
      WHERE j.status = 'queued'
        AND (q.status = 'pending'
          OR (q.status = 'processing' AND q.updated_at < now() - interval '5 minutes')
          OR (q.status = 'error' AND q.attempts < 3))
      ORDER BY j.created_at, q.idx
      LIMIT 1
      FOR UPDATE OF q SKIP LOCKED
   )
  RETURNING b.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_ai_block() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_ai_block() TO service_role;

-- Segredo do pg_cron
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'planning_ai_cron_secret') THEN
    PERFORM vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'planning_ai_cron_secret',
      'Autentica o pg_cron na edge function planning-ai'
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.verify_planning_ai_cron_secret(_secret text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM vault.decrypted_secrets
    WHERE name = 'planning_ai_cron_secret' AND decrypted_secret = _secret
  );
$$;

REVOKE ALL ON FUNCTION public.verify_planning_ai_cron_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_planning_ai_cron_secret(text) TO service_role;

-- ============================================================
-- 4. Finalizar recusa sugestão ainda a revisar
--    (cópia de 20261215000000; só a conferência nova mudou)
-- ============================================================

CREATE OR REPLACE FUNCTION public.finalize_planning(_planning_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.weekly_plannings%ROWTYPE;
  prev public.weekly_plannings%ROWTYPE;
  prev_sprint public.sprints%ROWTYPE;
  d record;
  label text;
  bad integer;
  project_ids uuid[];
  new_sprint uuid;
  n_created integer := 0;
  n_pulled integer := 0;
  n_carried integer := 0;
  n_backlog integer := 0;
  n_notified integer := 0;
  n_joined integer := 0;
  moved integer;
  person record;
BEGIN
  PERFORM public.assert_admin();
  SELECT * INTO p FROM public.weekly_plannings WHERE id = _planning_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Planning não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF p.status <> 'preparing' THEN
    RAISE EXCEPTION 'Este planning já foi finalizado.' USING ERRCODE = '23514';
  END IF;
  label := public.planning_week_label(p.week_start);

  -- Pendências atualizadas antes de conferir.
  PERFORM public.sync_planning_carryover(_planning_id);

  -- Conferências (sobre o que entra na semana)
  SELECT count(*) INTO bad FROM public.planning_drafts
   WHERE planning_id = _planning_id AND decision = 'include'
     AND source = 'ai' AND review_status = 'pending';
  IF bad > 0 THEN
    RAISE EXCEPTION '% sugestão(ões) da IA ainda a revisar. Confirme, edite ou exclua antes de finalizar.', bad
      USING ERRCODE = '23514';
  END IF;

  SELECT count(*) INTO bad FROM public.planning_drafts
   WHERE planning_id = _planning_id AND decision = 'include'
     AND (project_id IS NULL OR assignee_id IS NULL OR char_length(btrim(title)) < 2);
  IF bad > 0 THEN
    RAISE EXCEPTION '% atividade(s) sem título, projeto ou responsável. Complete antes de finalizar.', bad
      USING ERRCODE = '23514';
  END IF;

  -- Responsável pode ser qualquer pessoa ATIVA da plataforma (quem não é do projeto entra
  -- nele logo abaixo, antes de criar as tarefas).
  SELECT count(*) INTO bad FROM public.planning_drafts d
    LEFT JOIN public.profiles pr ON pr.id = d.assignee_id
   WHERE d.planning_id = _planning_id AND d.decision = 'include'
     AND NOT coalesce(pr.is_active, false);
  IF bad > 0 THEN
    RAISE EXCEPTION '% atividade(s) com responsável de conta desativada. Troque o responsável.', bad USING ERRCODE = '23514';
  END IF;

  SELECT count(*) INTO bad FROM public.planning_drafts d
    JOIN public.roadmap_items r ON r.id = d.task_id
   WHERE d.planning_id = _planning_id AND d.kind = 'existing'
     AND (r.sprint_id IS NOT NULL OR r.status = 'done');
  IF bad > 0 THEN
    RAISE EXCEPTION '% tarefa(s) puxada(s) do backlog já foram concluídas ou entraram em outra sprint. Tire da lista.', bad
      USING ERRCODE = '23514';
  END IF;

  SELECT coalesce(array_agg(DISTINCT project_id), '{}') INTO project_ids
    FROM public.planning_drafts WHERE planning_id = _planning_id AND decision = 'include';
  IF cardinality(project_ids) = 0 THEN
    RAISE EXCEPTION 'Nenhuma atividade para a semana. Crie ou puxe ao menos uma.' USING ERRCODE = '23514';
  END IF;

  -- 0. Quem vai trabalhar num projeto de que não participa entra na equipe dele.
  INSERT INTO public.project_members (project_id, user_id)
  SELECT DISTINCT d.project_id, d.assignee_id
    FROM public.planning_drafts d
   WHERE d.planning_id = _planning_id AND d.decision = 'include'
     AND NOT public.is_project_member(d.project_id, d.assignee_id)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n_joined = ROW_COUNT;

  -- 1. Sprint da semana (sprint da equipe com todos os projetos envolvidos)
  new_sprint := public.create_team_sprint('Semana ' || label, p.notes, p.week_start, p.week_end, project_ids);
  -- Liga já a sprint ao planning (ainda sem finalized_at): assim o que entra agora conta
  -- como planejado, mesmo que o planning seja finalizado no meio da semana.
  UPDATE public.weekly_plannings SET sprint_id = new_sprint WHERE id = _planning_id;

  -- 2. Fecha a semana anterior e move as pendências
  IF p.previous_planning_id IS NOT NULL THEN
    SELECT * INTO prev FROM public.weekly_plannings WHERE id = p.previous_planning_id FOR UPDATE;
    IF prev.sprint_id IS NOT NULL THEN
      SELECT * INTO prev_sprint FROM public.sprints WHERE id = prev.sprint_id;
      IF FOUND AND prev_sprint.status <> 'completed' AND prev_sprint.finished_at IS NULL THEN
        PERFORM public.complete_sprint(prev.sprint_id, 'keep', NULL);
      END IF;

      -- Puxadas para esta semana (com as mudanças feitas no planning)
      PERFORM set_config('sprintflow.reason',
        'Planning da semana ' || label || ': pendência da semana anterior puxada para esta semana.', true);
      FOR d IN
        SELECT * FROM public.planning_drafts
         WHERE planning_id = _planning_id AND kind = 'carryover' AND decision = 'include'
      LOOP
        UPDATE public.roadmap_items
           SET sprint_id = new_sprint,
               carry_over_count = carry_over_count + 1,
               assignee_id = d.assignee_id,
               estimated_minutes = coalesce(d.estimated_minutes, estimated_minutes),
               priority = d.priority
         WHERE id = d.task_id AND sprint_id = prev.sprint_id AND status <> 'done';
        GET DIAGNOSTICS moved = ROW_COUNT;
        n_carried := n_carried + moved;
      END LOOP;

      -- O resto das abertas volta para o backlog do projeto
      PERFORM set_config('sprintflow.reason',
        'Planning da semana ' || label || ': pendência da semana anterior não puxada, voltou para o backlog.', true);
      UPDATE public.roadmap_items
         SET sprint_id = NULL,
             carry_over_count = carry_over_count + 1
       WHERE sprint_id = prev.sprint_id AND status <> 'done';
      GET DIAGNOSTICS n_backlog = ROW_COUNT;

      UPDATE public.sprints
         SET close_snapshot = coalesce(close_snapshot, '{}'::jsonb) || jsonb_build_object(
               'destination', 'planning', 'target_sprint_id', new_sprint,
               'moved', n_carried + n_backlog, 'to_backlog', n_backlog)
       WHERE id = prev.sprint_id;
    END IF;

    UPDATE public.weekly_plannings SET status = 'closed', closed_at = now() WHERE id = prev.id;
  END IF;

  -- 3. Puxadas do backlog
  PERFORM set_config('sprintflow.reason', 'Planning da semana ' || label || ': puxada do backlog.', true);
  FOR d IN
    SELECT * FROM public.planning_drafts WHERE planning_id = _planning_id AND kind = 'existing'
  LOOP
    UPDATE public.roadmap_items
       SET sprint_id = new_sprint,
           assignee_id = d.assignee_id,
           estimated_minutes = coalesce(d.estimated_minutes, estimated_minutes),
           priority = d.priority
     WHERE id = d.task_id;
    n_pulled := n_pulled + 1;
  END LOOP;

  -- 4. Tarefas novas
  PERFORM set_config('sprintflow.reason', 'Planning da semana ' || label || '.', true);
  INSERT INTO public.roadmap_items
    (title, description, project_id, assignee_id, estimated_minutes, priority, task_type, status, sprint_id, user_id)
  SELECT btrim(d.title), nullif(btrim(coalesce(d.description, '')), ''), d.project_id, d.assignee_id,
         d.estimated_minutes, d.priority, d.task_type, 'backlog', new_sprint, auth.uid()
    FROM public.planning_drafts d
   WHERE d.planning_id = _planning_id AND d.kind = 'new';
  GET DIAGNOSTICS n_created = ROW_COUNT;
  PERFORM set_config('sprintflow.reason', '', true);

  -- 5. Planning em andamento (daqui para frente, o que entrar é "Não planejada")
  UPDATE public.weekly_plannings
     SET status = 'active', finalized_at = now(), finalized_by = auth.uid()
   WHERE id = _planning_id;

  -- 6. Aviso para cada pessoa
  FOR person IN
    SELECT assignee_id, count(*) AS n, coalesce(sum(estimated_minutes), 0)::int AS minutes
      FROM public.roadmap_items
     WHERE sprint_id = new_sprint AND assignee_id IS NOT NULL
     GROUP BY assignee_id
  LOOP
    PERFORM public.notify_user(
      person.assignee_id,
      'planning_week',
      'Sua semana: ' || person.n || CASE WHEN person.n = 1 THEN ' tarefa' ELSE ' tarefas' END
        || CASE WHEN person.minutes > 0 THEN ', ~' || public.format_minutes_pt(person.minutes) ELSE '' END,
      'Planning da semana ' || label || '. Veja suas tarefas em Minhas tarefas ou no quadro da sprint.',
      NULL);
    n_notified := n_notified + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'sprint_id', new_sprint,
    'created', n_created,
    'pulled', n_pulled,
    'carried', n_carried,
    'to_backlog', n_backlog,
    'people', n_notified,
    'joined', n_joined);
END;
$$;


REVOKE ALL ON FUNCTION public.finalize_planning(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalize_planning(uuid) TO authenticated;

COMMIT;

-- ============================================================
-- 5. Agendamento (fora da transação, como os outros)
-- ============================================================

DO $$
BEGIN
  PERFORM cron.unschedule('planning-ai');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'planning-ai',
  '* * * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://yebysppnnwvudnjyydra.supabase.co/functions/v1/planning-ai',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'planning_ai_cron_secret')
    ),
    body := '{"mode":"cron"}'::jsonb,
    timeout_milliseconds := 150000
  )
  WHERE EXISTS (SELECT 1 FROM public.ai_settings WHERE enabled)
    AND EXISTS (
      SELECT 1 FROM public.planning_ai_jobs
       WHERE status = 'queued'
          OR (status = 'merging' AND updated_at < now() - interval '1 minute')
    );
  $cron$
);

NOTIFY pgrst, 'reload schema';
