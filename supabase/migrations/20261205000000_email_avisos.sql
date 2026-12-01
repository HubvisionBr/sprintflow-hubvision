-- E-mail dos avisos (Etapa B).
--
--   1. notification_settings: uma linha só, com o liga/desliga do e-mail (começa DESLIGADO,
--      até o teste dar certo) e o endereço do site usado nos links. Só Admin lê e muda.
--   2. notifications.email_status: o que aconteceu com o e-mail de cada aviso
--      (queued = foi para a fila; skipped = não vai, com o motivo em email_error).
--   3. Segredo no vault para o pg_cron se identificar na edge function notifications-email.
--   4. pg_cron a cada minuto: só chama a função se o e-mail estiver ligado e houver aviso
--      das últimas 24 h ainda sem e-mail. Avisos mais antigos ficam só no sino.
--
-- A função monta o e-mail e põe na fila transactional_emails; quem envia é a
-- process-email-queue que já existe (mesma do e-mail de login).
--
-- Depende de 20261204000000_avisos_impedimentos.sql e de 20260417191739_email_infra.sql.
-- Rollback em supabase/rollbacks/20261205000000_email_avisos_rollback.sql.

BEGIN;

-- ============================================================
-- 1. Configuração
-- ============================================================

CREATE TABLE IF NOT EXISTS public.notification_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  email_enabled boolean NOT NULL DEFAULT false,
  app_url text NOT NULL DEFAULT 'https://sprintflow-hubvision.lovable.app'
    CHECK (app_url ~ '^https?://[^ ]+$'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

COMMENT ON TABLE public.notification_settings IS
  'Configuração do e-mail dos avisos (linha única). email_enabled começa desligado.';

INSERT INTO public.notification_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.notification_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read notification settings" ON public.notification_settings;
CREATE POLICY "Admins read notification settings"
ON public.notification_settings FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins update notification settings" ON public.notification_settings;
CREATE POLICY "Admins update notification settings"
ON public.notification_settings FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

REVOKE ALL ON public.notification_settings FROM authenticated;
GRANT SELECT ON public.notification_settings TO authenticated;
GRANT UPDATE (email_enabled, app_url) ON public.notification_settings TO authenticated;
GRANT ALL ON public.notification_settings TO service_role;

-- Quem mudou e quando.
CREATE OR REPLACE FUNCTION public.touch_notification_settings()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notification_settings_touch_trg ON public.notification_settings;
CREATE TRIGGER notification_settings_touch_trg
  BEFORE UPDATE ON public.notification_settings
  FOR EACH ROW EXECUTE FUNCTION public.touch_notification_settings();

-- ============================================================
-- 2. Situação do e-mail de cada aviso
-- ============================================================

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS email_status text CHECK (email_status IN ('queued', 'skipped')),
  ADD COLUMN IF NOT EXISTS email_error text;

CREATE INDEX IF NOT EXISTS notifications_email_pending_idx
  ON public.notifications (created_at) WHERE email_sent_at IS NULL;

-- ============================================================
-- 3. Segredo do pg_cron
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'notifications_email_cron_secret') THEN
    PERFORM vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'notifications_email_cron_secret',
      'Autentica o pg_cron na edge function notifications-email'
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.verify_notifications_email_cron_secret(_secret text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM vault.decrypted_secrets
    WHERE name = 'notifications_email_cron_secret'
      AND decrypted_secret = _secret
  );
$$;

REVOKE ALL ON FUNCTION public.verify_notifications_email_cron_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_notifications_email_cron_secret(text) TO service_role;

COMMIT;

-- ============================================================
-- 4. Agendamento (fora da transação, como os outros)
-- ============================================================

DO $$
BEGIN
  PERFORM cron.unschedule('notifications-email');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'notifications-email',
  '* * * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://yebysppnnwvudnjyydra.supabase.co/functions/v1/notifications-email',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'notifications_email_cron_secret')
    ),
    body := '{"mode":"cron"}'::jsonb,
    timeout_milliseconds := 30000
  )
  WHERE EXISTS (SELECT 1 FROM public.notification_settings WHERE email_enabled)
    AND EXISTS (
      SELECT 1 FROM public.notifications
       WHERE email_sent_at IS NULL AND created_at > now() - interval '24 hours'
    );
  $cron$
);

NOTIFY pgrst, 'reload schema';
