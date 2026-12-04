-- Desfaz a migration 20261205000000_email_avisos.sql.
-- Fica fora de supabase/migrations de propósito: a CLI nunca roda isto sozinha.
--
-- Parte A (padrão): para o envio. Os avisos continuam no sino normalmente.
-- Parte B (opcional): apaga a configuração, o segredo e as colunas de situação do e-mail.

-- ---------- Parte A ----------
DO $$
BEGIN
  PERFORM cron.unschedule('notifications-email');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

UPDATE public.notification_settings SET email_enabled = false;

-- ---------- Parte B (opcional) ----------
-- DROP TABLE IF EXISTS public.notification_settings;
-- DROP FUNCTION IF EXISTS public.touch_notification_settings();
-- DROP FUNCTION IF EXISTS public.verify_notifications_email_cron_secret(text);
-- DELETE FROM vault.secrets WHERE name = 'notifications_email_cron_secret';
-- ALTER TABLE public.notifications DROP COLUMN IF EXISTS email_status, DROP COLUMN IF EXISTS email_error;
-- NOTIFY pgrst, 'reload schema';
