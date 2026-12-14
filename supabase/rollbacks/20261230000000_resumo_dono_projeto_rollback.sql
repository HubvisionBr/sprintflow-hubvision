-- Desfaz 20261230000000_resumo_dono_projeto: tira o agendamento e apaga as tabelas do
-- resumo dos donos de projeto (os donos cadastrados e o histórico se perdem).

DO $$
BEGIN
  PERFORM cron.unschedule('project-owner-reports-hourly');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

BEGIN;
DROP TABLE IF EXISTS public.project_owner_report_runs;
DROP TABLE IF EXISTS public.project_owner_report_settings;
DROP TABLE IF EXISTS public.project_owner_reports;
DROP FUNCTION IF EXISTS public.touch_project_owner_reports();
COMMIT;
