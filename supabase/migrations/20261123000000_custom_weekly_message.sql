-- Mensagem personalizada: um texto digitado na tela Métricas que sai sozinho para o grupo
-- de WhatsApp escolhido, nos dias/horário configurados (padrão: sexta às 17h).
-- Usa a mesma estrutura dos relatórios automáticos (report_settings / report_runs, pg_cron
-- de hora em hora → edge function team-reports → webhook do n8n, que envia como texto).

ALTER TABLE public.report_settings DROP CONSTRAINT IF EXISTS report_settings_report_type_check;
ALTER TABLE public.report_settings
  ADD CONSTRAINT report_settings_report_type_check
  CHECK (report_type IN ('daily', 'weekly', 'custom'));

ALTER TABLE public.report_runs DROP CONSTRAINT IF EXISTS report_runs_report_type_check;
ALTER TABLE public.report_runs
  ADD CONSTRAINT report_runs_report_type_check
  CHECK (report_type IN ('daily', 'weekly', 'custom'));

ALTER TABLE public.report_settings
  ADD COLUMN IF NOT EXISTS message_text text;

COMMENT ON COLUMN public.report_settings.message_text IS
  'Mensagem personalizada (report_type = custom): o texto enviado ao grupo, do jeito que foi digitado.';

-- Começa desligada, aproveitando o grupo e o webhook já configurados no semanal.
INSERT INTO public.report_settings (report_type, enabled, send_hour, weekdays, whatsapp_target, webhook_url, webhook_secret)
SELECT 'custom', false, 17, '{5}', w.whatsapp_target, w.webhook_url, w.webhook_secret
FROM (SELECT 1) AS one
LEFT JOIN public.report_settings w ON w.report_type = 'weekly'
ON CONFLICT (report_type) DO NOTHING;
