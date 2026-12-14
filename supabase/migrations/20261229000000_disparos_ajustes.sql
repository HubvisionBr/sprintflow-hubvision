-- Disparos (relatórios automáticos): o pg_cron esperava só 30 s pela edge function
-- team-reports, mas ela espera até 45 s pela resposta do n8n (mais o tempo de montar o
-- PDF). O pg_net desistia antes e a chamada ficava sem resposta.
--
-- Reagenda o mesmo job ('team-reports-hourly', minuto 2 de cada hora, mesmo corpo e mesmo
-- segredo do vault) com 120 s de espera. Nada mais muda: o histórico (report_runs) não
-- ganha status novo; a edge function passa a gravar a tentativa antes de enviar e
-- atualiza para "sent"/"failed" quando o n8n responde.
--
-- Pode rodar mais de uma vez.
-- Rollback em supabase/rollbacks/20261229000000_disparos_ajustes_rollback.sql.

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
    timeout_milliseconds := 120000
  );
  $cron$
);
