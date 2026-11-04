-- Diagnóstico (somente leitura): mostra o que já existe no banco.
-- Rode no SQL Editor do Supabase e veja a coluna "ok".
select item, ok from (values
  -- extensões que os relatórios usam
  ('ext pg_cron',            exists(select 1 from pg_extension where extname = 'pg_cron')),
  ('ext pg_net',             exists(select 1 from pg_extension where extname = 'pg_net')),
  ('ext supabase_vault',     exists(select 1 from pg_extension where extname = 'supabase_vault')),
  -- funções base que a migration team_reports chama
  ('fn has_role',                  to_regprocedure('public.has_role(uuid, public.app_role)') is not null),
  ('fn can_access_roadmap_item',   exists(select 1 from pg_proc where proname = 'can_access_roadmap_item')),
  ('fn update_updated_at_column',  to_regprocedure('public.update_updated_at_column()') is not null),
  -- migrations locais anteriores (set–out/2026)
  ('20260908 bootstrap_admin_by_email', exists(select 1 from pg_proc where proname = 'bootstrap_admin_by_email')),
  ('20260918 roadmap_items.actual_hours', exists(select 1 from information_schema.columns where table_schema='public' and table_name='roadmap_items' and column_name='actual_hours')),
  ('20260928 projects.project_type',      exists(select 1 from information_schema.columns where table_schema='public' and table_name='projects' and column_name='project_type')),
  ('20260929 bucket task-attachments',    exists(select 1 from storage.buckets where id = 'task-attachments')),
  ('20261006 projects.mascot',            exists(select 1 from information_schema.columns where table_schema='public' and table_name='projects' and column_name='mascot')),
  -- migration pendente: 20261021000000_team_reports.sql
  ('20261021 projects.in_weekly_report',  exists(select 1 from information_schema.columns where table_schema='public' and table_name='projects' and column_name='in_weekly_report')),
  ('20261021 tabela report_settings',     to_regclass('public.report_settings') is not null),
  ('20261021 tabela report_runs',         to_regclass('public.report_runs') is not null),
  ('20261021 política activity (select)', exists(select 1 from pg_policies where tablename='roadmap_item_activity' and policyname='Members can view activity')),
  -- vault/cron podem nem existir: a consulta vira texto e só roda se a tabela existir.
  ('20261021 segredo no vault', case when to_regclass('vault.secrets') is null then false else
      (xpath('/row/n/text()', query_to_xml($q$select count(*) as n from vault.secrets where name = 'team_reports_cron_secret'$q$, false, true, '')))[1]::text::int > 0 end),
  ('20261021 cron team-reports-hourly', case when to_regclass('cron.job') is null then false else
      (xpath('/row/n/text()', query_to_xml($q$select count(*) as n from cron.job where jobname = 'team-reports-hourly'$q$, false, true, '')))[1]::text::int > 0 end),
  -- fila de e-mails de autenticação (migration email_infra, de abr/2026)
  ('20260417 cron da fila de e-mails', case when to_regclass('cron.job') is null then false else
      (xpath('/row/n/text()', query_to_xml($q$select count(*) as n from cron.job where command ilike '%process-email-queue%'$q$, false, true, '')))[1]::text::int > 0 end)
) as t(item, ok);
