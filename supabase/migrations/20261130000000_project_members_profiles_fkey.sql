-- Liga project_members.user_id a profiles.id com o nome que o frontend usa no embed
-- do PostgREST: profiles!project_members_user_id_profiles_fkey (Dashboard, Roadmap,
-- SprintBoard).
--
-- A migration 20260806175934 tentou criar essa ligação, mas checava o nome
-- project_members_user_id_fkey, que já existia apontando para auth.users (criado junto
-- com a tabela). Por isso ela não fazia nada, e um banco montado só pelas migrations
-- ficava sem a ligação com profiles, quebrando as telas Projetos, Roadmap e Quadro.
--
-- Idempotente: se o banco já tem a constraint (caso de produção), não faz nada.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'project_members_user_id_profiles_fkey'
      AND conrelid = 'public.project_members'::regclass
  ) THEN
    -- NOT VALID: não falha se existir membro sem profile; linhas novas já são checadas.
    ALTER TABLE public.project_members
      ADD CONSTRAINT project_members_user_id_profiles_fkey
      FOREIGN KEY (user_id) REFERENCES public.profiles(id)
      ON DELETE CASCADE
      NOT VALID;

    BEGIN
      ALTER TABLE public.project_members
        VALIDATE CONSTRAINT project_members_user_id_profiles_fkey;
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'project_members tem user_id sem profile; constraint mantida como NOT VALID.';
    END;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
