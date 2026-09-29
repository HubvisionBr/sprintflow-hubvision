-- A política de INSERT em storage.objects checava a coluna legada "owner"
-- (uuid), que as versões atuais do Supabase Storage não preenchem mais —
-- só "owner_id" (text) é populado automaticamente a partir do JWT. Com
-- isso, todo upload de anexo era bloqueado por RLS mesmo com o bucket
-- existindo e o usuário tendo acesso à tarefa.

DROP POLICY IF EXISTS "Members can upload task attachment files" ON storage.objects;
CREATE POLICY "Members can upload task attachment files"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'task-attachments'
  AND owner_id = (auth.uid())::text
  AND public.can_access_roadmap_item(((storage.foldername(name))[1])::uuid, auth.uid())
);
