-- Desfaz 20261229000000_disparos_ajustes: volta o job 'team-reports-hourly' para a
-- espera de 30 s (como em 20261021000000_team_reports.sql).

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
