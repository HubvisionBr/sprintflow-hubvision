-- Apelido e foto de perfil.
--   * profiles.display_name: como a pessoa quer ser chamada no app e nos relatórios.
--   * profiles.avatar_url:   URL pública da foto, guardada no bucket "avatars".
-- Cada pessoa só altera esses dois campos, e só no próprio perfil.
-- Tudo idempotente: pode rodar de novo sem quebrar.

-- ============================================================
-- 1. Colunas
-- ============================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS avatar_url text;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_display_name_length;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_display_name_length
  CHECK (display_name IS NULL OR char_length(btrim(display_name)) BETWEEN 1 AND 40);

COMMENT ON COLUMN public.profiles.display_name IS 'Apelido: como a pessoa aparece no app e nos relatórios. NULL = usa o e-mail.';
COMMENT ON COLUMN public.profiles.avatar_url IS 'URL pública da foto de perfil (bucket avatars). NULL = mostra as iniciais.';

-- ============================================================
-- 2. Quem pode alterar o perfil
--    O usuário logado só atualiza a própria linha, e só as colunas de apelido e foto
--    (e-mail e is_active continuam com o Admin, pela edge function admin-users).
-- ============================================================

REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (display_name, avatar_url) ON public.profiles TO authenticated;

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- ============================================================
-- 3. Busca de colegas (montar equipe): também pelo apelido, e devolve apelido e foto.
--    O tipo de retorno mudou, então a função precisa ser recriada.
-- ============================================================

DROP FUNCTION IF EXISTS public.search_profiles(text);
CREATE FUNCTION public.search_profiles(_search text)
RETURNS TABLE(id uuid, email text, display_name text, avatar_url text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.email, p.display_name, p.avatar_url
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND char_length(coalesce(_search, '')) >= 2
    AND (p.email ILIKE '%' || _search || '%' OR p.display_name ILIKE '%' || _search || '%')
    AND p.id <> auth.uid()
  ORDER BY coalesce(p.display_name, p.email)
  LIMIT 20;
$$;

REVOKE ALL ON FUNCTION public.search_profiles(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_profiles(text) TO authenticated;

-- ============================================================
-- 4. Bucket das fotos
--    Público para leitura (a foto aparece para todo mundo do time pela URL).
--    Cada pessoa grava, troca e apaga só na própria pasta: avatars/<user id>/...
-- ============================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,
  2097152, -- 2MB; o app já reduz a foto para 256x256 antes de enviar
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Avatars are readable" ON storage.objects;
CREATE POLICY "Avatars are readable"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Users upload own avatar" ON storage.objects;
CREATE POLICY "Users upload own avatar"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (auth.uid())::text);

DROP POLICY IF EXISTS "Users update own avatar" ON storage.objects;
CREATE POLICY "Users update own avatar"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (auth.uid())::text)
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (auth.uid())::text);

DROP POLICY IF EXISTS "Users delete own avatar" ON storage.objects;
CREATE POLICY "Users delete own avatar"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (auth.uid())::text);
