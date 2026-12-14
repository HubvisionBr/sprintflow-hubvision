-- Resumo diário por e-mail para os donos dos projetos.
--
-- Em cada projeto o Admin liga o resumo e cadastra um ou mais donos (nome + e-mail).
-- A edge function project-owner-reports roda de hora em hora (pg_cron) e, no horário
-- configurado (padrão 8h, segunda a sexta, Brasília), manda a cada dono um e-mail com o
-- que andou no projeto nos dias inteiros desde o último dia de envio: concluídas,
-- entregues para teste, em andamento, impedidas e próximas. Sem horas, sem links e sem
-- "reprovada no QA" (assunto interno). Projeto sem movimento no período não recebe e-mail.
--
-- O e-mail sai pelo mesmo webhook do n8n do "E-mail dos avisos" (notification_settings),
-- então o n8n não muda. O cron usa o mesmo segredo do vault dos relatórios
-- (team_reports_cron_secret).
--
-- Pode rodar mais de uma vez.
-- Rollback em supabase/rollbacks/20261230000000_resumo_dono_projeto_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Donos de cada projeto (só o Admin vê e edita)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.project_owner_reports (
  project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  -- [{ "name": "Fulano", "email": "fulano@empresa.com" }, ...]
  recipients jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(recipients) = 'array'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

COMMENT ON TABLE public.project_owner_reports IS
  'Resumo diário por e-mail para os donos do projeto: liga/desliga e destinatários (nome + e-mail).';

ALTER TABLE public.project_owner_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins veem donos dos projetos" ON public.project_owner_reports;
CREATE POLICY "Admins veem donos dos projetos"
ON public.project_owner_reports FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins cadastram donos dos projetos" ON public.project_owner_reports;
CREATE POLICY "Admins cadastram donos dos projetos"
ON public.project_owner_reports FOR INSERT TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins alteram donos dos projetos" ON public.project_owner_reports;
CREATE POLICY "Admins alteram donos dos projetos"
ON public.project_owner_reports FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins removem donos dos projetos" ON public.project_owner_reports;
CREATE POLICY "Admins removem donos dos projetos"
ON public.project_owner_reports FOR DELETE TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_owner_reports TO authenticated;
GRANT ALL ON public.project_owner_reports TO service_role;

-- ============================================================
-- 2. Horário e dias do envio (linha única)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.project_owner_report_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT true,
  send_hour int NOT NULL DEFAULT 8 CHECK (send_hour BETWEEN 0 AND 23),
  weekdays int[] NOT NULL DEFAULT '{1,2,3,4,5}' CHECK (weekdays <@ ARRAY[0,1,2,3,4,5,6]),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

COMMENT ON TABLE public.project_owner_report_settings IS
  'Horário (Brasília) e dias do resumo dos donos de projeto. Cada projeto ainda precisa estar ligado.';

INSERT INTO public.project_owner_report_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.project_owner_report_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins veem horário do resumo dos donos" ON public.project_owner_report_settings;
CREATE POLICY "Admins veem horário do resumo dos donos"
ON public.project_owner_report_settings FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins alteram horário do resumo dos donos" ON public.project_owner_report_settings;
CREATE POLICY "Admins alteram horário do resumo dos donos"
ON public.project_owner_report_settings FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

GRANT SELECT, UPDATE ON public.project_owner_report_settings TO authenticated;
GRANT ALL ON public.project_owner_report_settings TO service_role;

-- Quem mudou e quando (nas duas tabelas acima).
CREATE OR REPLACE FUNCTION public.touch_project_owner_reports()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := COALESCE(auth.uid(), NEW.updated_by);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS project_owner_reports_touch ON public.project_owner_reports;
CREATE TRIGGER project_owner_reports_touch
BEFORE INSERT OR UPDATE ON public.project_owner_reports
FOR EACH ROW EXECUTE FUNCTION public.touch_project_owner_reports();

DROP TRIGGER IF EXISTS project_owner_report_settings_touch ON public.project_owner_report_settings;
CREATE TRIGGER project_owner_report_settings_touch
BEFORE UPDATE ON public.project_owner_report_settings
FOR EACH ROW EXECUTE FUNCTION public.touch_project_owner_reports();

-- ============================================================
-- 3. Histórico dos envios (um por projeto e dia)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.project_owner_report_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  -- "owner:AAAA-MM-DD" (dia do envio, Brasília): evita mandar duas vezes no mesmo dia.
  period_key text NOT NULL,
  period_label text,
  trigger text NOT NULL CHECK (trigger IN ('cron', 'test')),
  status text NOT NULL CHECK (status IN ('sending', 'sent', 'failed', 'skipped')),
  recipients text[] NOT NULL DEFAULT '{}',
  subject text,
  content_text text,
  content_html text,
  error text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_project_owner_report_runs_created
  ON public.project_owner_report_runs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_project_owner_report_runs_project
  ON public.project_owner_report_runs(project_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_project_owner_report_runs_cron_unique
  ON public.project_owner_report_runs(project_id, period_key)
  WHERE trigger = 'cron' AND status IN ('sending', 'sent', 'skipped');

ALTER TABLE public.project_owner_report_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins veem histórico do resumo dos donos" ON public.project_owner_report_runs;
CREATE POLICY "Admins veem histórico do resumo dos donos"
ON public.project_owner_report_runs FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

GRANT SELECT ON public.project_owner_report_runs TO authenticated;
GRANT ALL ON public.project_owner_report_runs TO service_role;

COMMIT;

-- ============================================================
-- 4. Agendamento: de hora em hora (minuto 7); a função decide se é a hora.
-- ============================================================

DO $$
BEGIN
  PERFORM cron.unschedule('project-owner-reports-hourly');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'project-owner-reports-hourly',
  '7 * * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://yebysppnnwvudnjyydra.supabase.co/functions/v1/project-owner-reports',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'team_reports_cron_secret')
    ),
    body := '{"mode":"cron"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);
