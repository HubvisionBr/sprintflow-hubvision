-- E-mail dos avisos pelo n8n.
--
-- O banco não tem a fila de e-mails do Lovable (schema pgmq), então o e-mail dos avisos
-- passa a sair pelo n8n, como os relatórios do WhatsApp: a edge function notifications-email
-- monta o e-mail pronto e chama um webhook do n8n, que envia pelo SMTP da HubVision.
--
--   webhook_url    → endereço do webhook do fluxo "SprintFlow · E-mail dos avisos" no n8n.
--   webhook_secret → valor do header x-sprintflow-secret (o mesmo do Header Auth no n8n).
--
-- Só Admin lê e muda (mesmas políticas de notification_settings).
-- Depende de 20261205000000_email_avisos.sql.

BEGIN;

ALTER TABLE public.notification_settings
  ADD COLUMN IF NOT EXISTS webhook_url text CHECK (webhook_url IS NULL OR webhook_url ~ '^https?://[^ ]+$'),
  ADD COLUMN IF NOT EXISTS webhook_secret text;

COMMENT ON COLUMN public.notification_settings.webhook_url IS
  'Webhook do n8n que envia o e-mail dos avisos.';
COMMENT ON COLUMN public.notification_settings.webhook_secret IS
  'Enviado no header x-sprintflow-secret; o n8n confere no Header Auth do webhook.';

GRANT UPDATE (email_enabled, app_url, webhook_url, webhook_secret) ON public.notification_settings TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
