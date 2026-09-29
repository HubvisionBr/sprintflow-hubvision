-- O bucket de storage "task-attachments" nunca foi criado, apesar das
-- políticas de storage.objects já existirem (migration 20260728163702).
-- Sem o bucket, todo upload de anexo falha com "Bucket not found" — isso
-- afetava tanto os anexos existentes (TaskAttachments/TaskDetailModal)
-- quanto o novo anexo de imagem na criação da tarefa.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'task-attachments',
  'task-attachments',
  false,
  10485760, -- 10MB, mesmo limite já validado no cliente (src/lib/validation.ts)
  ARRAY[
    'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml',
    'application/pdf', 'text/plain', 'text/csv', 'application/zip',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
ON CONFLICT (id) DO NOTHING;
