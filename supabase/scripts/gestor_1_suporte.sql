-- Passo 1, logo depois da migration 20270106000000_gestor.sql: libera a tela do Gestor para quem
-- dá suporte (continua Admin, com tudo o que já tinha).
DO $$
DECLARE
  suporte uuid;
BEGIN
  SELECT id INTO STRICT suporte FROM public.profiles WHERE email = 'jeanricardo147@gmail.com' AND is_active;
  INSERT INTO public.manager_access (user_id, kind) VALUES (suporte, 'support') ON CONFLICT (user_id) DO NOTHING;
END $$;
