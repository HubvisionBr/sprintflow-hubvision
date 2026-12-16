-- Passo 2, SÓ DEPOIS de o site com a tela do Gestor estar no ar: a conta do gestor deixa de ser
-- Admin e passa a só ver. Antes disso a pessoa perderia o acesso de Admin sem ganhar a tela.
-- Para voltar: apagar a linha de manager_access e incluir de novo (user_id, 'admin') em user_roles.
BEGIN;
DO $$
DECLARE
  gestor uuid;
BEGIN
  SELECT id INTO STRICT gestor FROM public.profiles WHERE email = 'raphael@hubvision.com.br' AND is_active;
  INSERT INTO public.manager_access (user_id, kind) VALUES (gestor, 'manager')
    ON CONFLICT (user_id) DO UPDATE SET kind = EXCLUDED.kind;
  DELETE FROM public.user_roles WHERE user_id = gestor AND role = 'admin';
END $$;
COMMIT;
