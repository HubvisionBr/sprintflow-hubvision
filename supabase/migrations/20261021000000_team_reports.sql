-- Relatórios automáticos da equipe:
--   * diário  → resumo da equipe no WhatsApp privado de cada gestor
--   * semanal → resumo do que foi entregue nos projetos externos, para o grupo de WhatsApp
-- O SprintFlow monta o conteúdo (edge function team-reports) e entrega para um webhook do
-- n8n, que só faz o envio pelo WhatsApp.

-- ============================================================
-- Extensões do agendamento (seção 4). O banco atual veio do schema.sql e não tem
-- pg_cron; sem isso a migration para em "schema cron does not exist".
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS supabase_vault;

-- ============================================================
-- 0. Reparo do histórico de atividades
--    O banco atual foi montado a partir do schema.sql, que liga RLS em
--    roadmap_item_activity sem nenhuma política: ninguém lia o histórico pelo app
--    (a "chama" de tarefas do dia e o histórico da tarefa ficavam sempre vazios).
--    Recria as políticas e o gatilho; tudo idempotente.
-- ============================================================

GRANT SELECT, INSERT ON public.roadmap_item_activity TO authenticated;
GRANT ALL ON public.roadmap_item_activity TO service_role;

DROP POLICY IF EXISTS "Members can view activity" ON public.roadmap_item_activity;
CREATE POLICY "Members can view activity"
  ON public.roadmap_item_activity FOR SELECT TO authenticated
  USING (public.can_access_roadmap_item(roadmap_item_id, auth.uid()));

DROP POLICY IF EXISTS "Members can insert activity" ON public.roadmap_item_activity;
CREATE POLICY "Members can insert activity"
  ON public.roadmap_item_activity FOR INSERT TO authenticated
  WITH CHECK (
    public.can_access_roadmap_item(roadmap_item_id, auth.uid())
    AND (user_id IS NULL OR user_id = auth.uid())
  );

CREATE OR REPLACE FUNCTION public.log_roadmap_item_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.roadmap_item_activity (roadmap_item_id, user_id, action, from_value, to_value)
    VALUES (NEW.id, auth.uid(), 'created', NULL, NEW.status);
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.roadmap_item_activity (roadmap_item_id, user_id, action, from_value, to_value)
    VALUES (NEW.id, auth.uid(), 'status_change', OLD.status, NEW.status);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.log_roadmap_item_status_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS roadmap_item_activity_trigger ON public.roadmap_items;
CREATE TRIGGER roadmap_item_activity_trigger
  AFTER INSERT OR UPDATE OF status ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.log_roadmap_item_status_change();

-- ============================================================
-- 1. Quais projetos entram no relatório semanal (o resto é interno)
-- ============================================================

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS in_weekly_report boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.projects.in_weekly_report IS
  'Quando true, as entregas deste projeto aparecem no relatório semanal enviado ao grupo geral.';

-- ============================================================
-- 2. Configuração de cada relatório (uma linha por tipo)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.report_settings (
  report_type text PRIMARY KEY CHECK (report_type IN ('daily', 'weekly')),
  enabled boolean NOT NULL DEFAULT false,
  -- Hora local (America/Sao_Paulo) em que o envio acontece.
  send_hour smallint NOT NULL CHECK (send_hour BETWEEN 0 AND 23),
  -- Dias da semana do envio: 0 = domingo … 6 = sábado.
  weekdays smallint[] NOT NULL,
  -- Números de WhatsApp dos gestores (relatório diário), só dígitos com DDI: 5511999990000.
  recipients text[] NOT NULL DEFAULT '{}',
  -- Grupo de WhatsApp (relatório semanal): id/JID ou nome, do jeito que o n8n espera.
  whatsapp_target text,
  -- Webhook do n8n que recebe o relatório pronto.
  webhook_url text,
  -- Enviado no header x-sprintflow-secret, para o n8n recusar chamadas de fora.
  webhook_secret text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

INSERT INTO public.report_settings (report_type, send_hour, weekdays)
VALUES
  ('daily', 8, '{1,2,3,4,5}'),
  ('weekly', 17, '{5}')
ON CONFLICT (report_type) DO NOTHING;

DROP TRIGGER IF EXISTS update_report_settings_updated_at ON public.report_settings;
CREATE TRIGGER update_report_settings_updated_at
  BEFORE UPDATE ON public.report_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.report_settings ENABLE ROW LEVEL SECURITY;

GRANT SELECT, UPDATE ON public.report_settings TO authenticated;
GRANT ALL ON public.report_settings TO service_role;

DROP POLICY IF EXISTS "Admins veem configuração dos relatórios" ON public.report_settings;
CREATE POLICY "Admins veem configuração dos relatórios"
  ON public.report_settings FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins alteram configuração dos relatórios" ON public.report_settings;
CREATE POLICY "Admins alteram configuração dos relatórios"
  ON public.report_settings FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- ============================================================
-- 3. Histórico de envios
-- ============================================================

CREATE TABLE IF NOT EXISTS public.report_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_type text NOT NULL CHECK (report_type IN ('daily', 'weekly')),
  -- Identifica o período (ex.: daily:2026-10-21, weekly:2026-W43) para não enviar duas vezes.
  period_key text NOT NULL,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  trigger text NOT NULL CHECK (trigger IN ('cron', 'manual')),
  -- skipped: o semanal não tinha nenhuma entrega, então nada foi mandado para o grupo.
  status text NOT NULL CHECK (status IN ('sent', 'failed', 'skipped')),
  channel text NOT NULL CHECK (channel IN ('email', 'whatsapp')),
  recipients text[] NOT NULL DEFAULT '{}',
  subject text,
  content_text text,
  content_html text,
  metrics jsonb,
  error text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_report_runs_created ON public.report_runs(created_at DESC);

-- Rede de segurança contra envio automático duplicado do mesmo período.
CREATE UNIQUE INDEX IF NOT EXISTS idx_report_runs_cron_sent_unique
  ON public.report_runs(report_type, period_key)
  WHERE trigger = 'cron' AND status = 'sent';

ALTER TABLE public.report_runs ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.report_runs TO authenticated;
GRANT ALL ON public.report_runs TO service_role;

DROP POLICY IF EXISTS "Admins veem histórico dos relatórios" ON public.report_runs;
CREATE POLICY "Admins veem histórico dos relatórios"
  ON public.report_runs FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- ============================================================
-- 4. Agendamento: o pg_cron chama a edge function de hora em hora e ela decide,
--    pela configuração acima, se algum relatório está na hora de sair.
-- ============================================================

-- Segredo que o cron usa para se identificar na edge function. Gerado aqui mesmo e
-- guardado no vault, para não precisar configurar nada à mão.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'team_reports_cron_secret') THEN
    PERFORM vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'team_reports_cron_secret',
      'Autentica o pg_cron na edge function team-reports'
    );
  END IF;
END $$;

-- A edge function confere o segredo por aqui (só o service_role pode chamar).
CREATE OR REPLACE FUNCTION public.verify_team_reports_cron_secret(_secret text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM vault.decrypted_secrets
    WHERE name = 'team_reports_cron_secret'
      AND decrypted_secret = _secret
  );
$$;

REVOKE ALL ON FUNCTION public.verify_team_reports_cron_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_team_reports_cron_secret(text) TO service_role;

DO $$
BEGIN
  PERFORM cron.unschedule('team-reports-hourly');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'team-reports-hourly',
  '2 * * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://yebysppnnwvudnjyydra.supabase.co/functions/v1/team-reports',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'team_reports_cron_secret')
    ),
    body := '{"mode":"cron"}'::jsonb,
    timeout_milliseconds := 30000
  );
  $cron$
);
