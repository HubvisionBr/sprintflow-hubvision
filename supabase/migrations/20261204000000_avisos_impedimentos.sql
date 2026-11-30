-- Avisos na plataforma (sino) + impedimento com pessoa e tarefa (Etapa A).
--
--   1. task_impediments.blocking_user_id: de quem a tarefa depende ("Dependo de outra pessoa").
--   2. Tabela notifications: avisos de cada pessoa. Só o dono lê e marca como lido.
--      email_sent_at fica para a Etapa B (envio por e-mail).
--   3. block_roadmap_item ganha a pessoa e a tarefa ligada:
--        - motivo "person": pessoa obrigatória (membro do projeto, não você);
--        - motivo "task": ligar uma tarefa que já existe OU criar a demanda (um dos dois).
--      A tarefa ligada vira o demand_task_id: concluí-la destrava, como na Fase 2.
--   4. Avisos gerados no banco (valem para a tela, a IA e qualquer outro caminho):
--        - "Fulano depende de você" para a pessoa citada;
--        - "Nova tarefa para você" para o responsável pela demanda;
--        - "Sua tarefa está travando outra" para o responsável pela tarefa ligada;
--        - "Sua tarefa foi destravada" para quem sinalizou, quando outro resolve.
--      Ninguém recebe aviso do que ele mesmo fez, nem contas desativadas.
--   5. Limpeza: avisos lidos há mais de 90 dias são apagados todo dia.
--
-- Depende de 20261203000000_impedimentos_demanda.sql.
-- Rollback em supabase/rollbacks/20261204000000_avisos_impedimentos_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Pessoa de quem a tarefa depende
-- ============================================================

ALTER TABLE public.task_impediments
  ADD COLUMN IF NOT EXISTS blocking_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.task_impediments.blocking_user_id IS
  'Motivo "Dependo de outra pessoa": quem precisa agir para a tarefa andar.';

-- ============================================================
-- 2. Avisos
-- ============================================================

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  type text NOT NULL CHECK (type IN ('impediment_person', 'demand_assigned', 'linked_task', 'impediment_resolved')),
  title text NOT NULL,
  body text,
  roadmap_item_id uuid REFERENCES public.roadmap_items(id) ON DELETE CASCADE,
  read_at timestamptz,
  email_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.notifications IS
  'Avisos de cada pessoa (sino). Criados só pelo banco; o app lê e marca como lido.';

CREATE INDEX IF NOT EXISTS notifications_user_created_idx ON public.notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_user_unread_idx ON public.notifications (user_id) WHERE read_at IS NULL;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own notifications" ON public.notifications;
CREATE POLICY "Users read own notifications"
ON public.notifications FOR SELECT TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users mark own notifications" ON public.notifications;
CREATE POLICY "Users mark own notifications"
ON public.notifications FOR UPDATE TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users delete own notifications" ON public.notifications;
CREATE POLICY "Users delete own notifications"
ON public.notifications FOR DELETE TO authenticated
USING (user_id = auth.uid());

-- O app só lê, marca como lido (read_at) e apaga. Nada de criar ou mudar o texto.
REVOKE ALL ON public.notifications FROM authenticated;
GRANT SELECT, DELETE ON public.notifications TO authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;

-- Cria um aviso. Ignora: sem destinatário, avisar a si mesmo e conta desativada.
CREATE OR REPLACE FUNCTION public.notify_user(
  _user_id uuid,
  _type text,
  _title text,
  _body text,
  _item_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF _user_id IS NULL OR _user_id IS NOT DISTINCT FROM auth.uid() THEN
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id AND coalesce(is_active, true)) THEN
    RETURN;
  END IF;
  INSERT INTO public.notifications (user_id, actor_id, type, title, body, roadmap_item_id)
  VALUES (_user_id, auth.uid(), _type, left(_title, 200), left(_body, 1000), _item_id);
END;
$$;

REVOKE ALL ON FUNCTION public.notify_user(uuid, text, text, text, uuid) FROM PUBLIC, anon, authenticated;

-- Nome curto para os textos: apelido, ou a parte do e-mail antes do @.
CREATE OR REPLACE FUNCTION public.person_short_name(_user_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(
    (SELECT coalesce(nullif(btrim(p.display_name), ''), nullif(split_part(p.email, '@', 1), ''))
       FROM public.profiles p WHERE p.id = _user_id),
    'Alguém'
  );
$$;

REVOKE ALL ON FUNCTION public.person_short_name(uuid) FROM PUBLIC, anon, authenticated;

-- ============================================================
-- 3. Demanda com aviso ao responsável (mesma regra da Fase 2 + aviso)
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
    RAISE EXCEPTION 'Este impedimento já tem uma tarefa ligada.' USING ERRCODE = '23505';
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

  PERFORM public.notify_user(
    _assignee_id,
    'demand_assigned',
    'Nova tarefa para você: ' || demand_title,
    public.person_short_name(auth.uid()) || ' está impedido em "' || it.title || '" e precisa desta tarefa. '
      || 'Motivo: ' || imp.justification,
    demand_id
  );

  RETURN demand_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_impediment_demand(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_impediment_demand(uuid, uuid, text) TO authenticated;

-- ============================================================
-- 4. Sinalizar impedimento com pessoa e/ou tarefa
-- ============================================================

DROP FUNCTION IF EXISTS public.block_roadmap_item(uuid, text, text, uuid, text);

CREATE OR REPLACE FUNCTION public.block_roadmap_item(
  _item_id uuid,
  _category text,
  _justification text,
  _demand_assignee_id uuid DEFAULT NULL,
  _demand_title text DEFAULT NULL,
  _blocking_user_id uuid DEFAULT NULL,
  _linked_task_id uuid DEFAULT NULL
)
RETURNS public.task_impediments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  it public.roadmap_items%ROWTYPE;
  linked public.roadmap_items%ROWTYPE;
  imp public.task_impediments;
  actor text;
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

  -- Pessoa de quem depende
  IF _category = 'person' THEN
    IF _blocking_user_id IS NULL THEN
      RAISE EXCEPTION 'Escolha de quem a tarefa depende.' USING ERRCODE = '23514';
    END IF;
    IF _blocking_user_id = auth.uid() THEN
      RAISE EXCEPTION 'Escolha outra pessoa: você não pode depender de si mesmo.' USING ERRCODE = '23514';
    END IF;
    IF it.project_id IS NULL OR NOT public.is_project_member(it.project_id, _blocking_user_id) THEN
      RAISE EXCEPTION 'A pessoa precisa ser membro do projeto.' USING ERRCODE = '23514';
    END IF;
  ELSIF _blocking_user_id IS NOT NULL THEN
    _blocking_user_id := NULL;
  END IF;

  -- Tarefa ligada (já existente)
  IF _linked_task_id IS NOT NULL THEN
    IF _demand_assignee_id IS NOT NULL THEN
      RAISE EXCEPTION 'Escolha uma tarefa existente OU crie uma nova, não as duas.' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO linked FROM public.roadmap_items WHERE id = _linked_task_id;
    IF NOT FOUND OR linked.project_id IS DISTINCT FROM it.project_id OR linked.id = it.id THEN
      RAISE EXCEPTION 'Escolha outra tarefa do mesmo projeto.' USING ERRCODE = '23514';
    END IF;
    IF linked.status = 'done' THEN
      RAISE EXCEPTION 'Essa tarefa já está concluída; ela não impede nada.' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF _category = 'task' AND _linked_task_id IS NULL AND _demand_assignee_id IS NULL THEN
    RAISE EXCEPTION 'Escolha a tarefa de que esta depende, ou crie uma nova com responsável.' USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.task_impediments (
    roadmap_item_id, project_id, category, justification, previous_status, created_by,
    blocking_user_id, demand_task_id
  ) VALUES (
    _item_id, it.project_id, _category, btrim(_justification), it.status, auth.uid(),
    _blocking_user_id, _linked_task_id
  )
  RETURNING * INTO imp;

  UPDATE public.roadmap_items SET status = 'blocked' WHERE id = _item_id;

  -- Demanda nova (avisa o responsável dentro de create_impediment_demand)
  IF _demand_assignee_id IS NOT NULL THEN
    PERFORM public.create_impediment_demand(_item_id, _demand_assignee_id, _demand_title);
  END IF;

  actor := public.person_short_name(auth.uid());

  -- Pessoa citada (se ela já recebeu o aviso da demanda, não avisa de novo)
  IF _blocking_user_id IS NOT NULL AND _blocking_user_id IS DISTINCT FROM _demand_assignee_id THEN
    PERFORM public.notify_user(
      _blocking_user_id,
      'impediment_person',
      actor || ' depende de você em "' || it.title || '"',
      'Motivo: ' || btrim(_justification),
      _item_id
    );
  END IF;

  -- Responsável pela tarefa ligada
  IF _linked_task_id IS NOT NULL AND linked.assignee_id IS DISTINCT FROM _blocking_user_id THEN
    PERFORM public.notify_user(
      linked.assignee_id,
      'linked_task',
      'Sua tarefa "' || linked.title || '" está travando outra',
      actor || ' está impedido em "' || it.title || '" até ela ser concluída. Motivo: ' || btrim(_justification),
      _linked_task_id
    );
  END IF;

  SELECT * INTO imp FROM public.task_impediments WHERE id = imp.id;
  RETURN imp;
END;
$$;

REVOKE ALL ON FUNCTION public.block_roadmap_item(uuid, text, text, uuid, text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.block_roadmap_item(uuid, text, text, uuid, text, uuid, uuid) TO authenticated;

-- ============================================================
-- 5. "Sua tarefa foi destravada" para quem sinalizou
--    Vale para todos os caminhos: resolver à mão, demanda concluída, IA.
-- ============================================================

CREATE OR REPLACE FUNCTION public.notify_impediment_resolved()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  task_title text;
BEGIN
  SELECT title INTO task_title FROM public.roadmap_items WHERE id = NEW.roadmap_item_id;
  PERFORM public.notify_user(
    NEW.created_by,
    'impediment_resolved',
    'Sua tarefa foi destravada: ' || coalesce(task_title, 'tarefa'),
    coalesce(NEW.resolution_note, 'O impedimento foi resolvido.'),
    NEW.roadmap_item_id
  );
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_impediment_resolved() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS task_impediment_resolved_notify_trg ON public.task_impediments;
CREATE TRIGGER task_impediment_resolved_notify_trg
  AFTER UPDATE OF resolved_at ON public.task_impediments
  FOR EACH ROW
  WHEN (OLD.resolved_at IS NULL AND NEW.resolved_at IS NOT NULL)
  EXECUTE FUNCTION public.notify_impediment_resolved();

COMMIT;

-- ============================================================
-- 6. Limpeza diária (fora da transação, como os outros agendamentos)
-- ============================================================

DO $$
BEGIN
  PERFORM cron.unschedule('notifications-cleanup');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'notifications-cleanup',
  '30 6 * * *',
  $$DELETE FROM public.notifications WHERE read_at IS NOT NULL AND read_at < now() - interval '90 days'$$
);

NOTIFY pgrst, 'reload schema';
