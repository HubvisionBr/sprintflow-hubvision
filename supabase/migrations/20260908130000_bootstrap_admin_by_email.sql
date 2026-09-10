CREATE OR REPLACE FUNCTION public.bootstrap_admin_by_email(_email text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    target_user auth.users%ROWTYPE;
BEGIN
    IF _email IS NULL OR btrim(_email) = '' THEN
        RAISE EXCEPTION 'Informe um e-mail válido.' USING ERRCODE = '22023';
    END IF;

    SELECT *
      INTO target_user
      FROM auth.users
     WHERE lower(email) = lower(btrim(_email))
     LIMIT 1;

    IF target_user.id IS NULL THEN
        RAISE EXCEPTION 'Usuário não encontrado em auth.users: %', btrim(_email)
            USING ERRCODE = 'P0002';
    END IF;

    INSERT INTO public.profiles (id, email)
    VALUES (target_user.id, target_user.email)
    ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email;

    INSERT INTO public.user_roles (user_id, role)
    VALUES (target_user.id, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;

    RETURN target_user.id;
END;
$$;

REVOKE ALL ON FUNCTION public.bootstrap_admin_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bootstrap_admin_by_email(text) TO service_role;