import { supabase } from "@/integrations/supabase/client";

const BUCKET = "task-attachments";

/** Sobe um arquivo pro bucket de anexos e registra em task_attachments. */
export async function uploadTaskAttachment(taskId: string, userId: string, file: File) {
  const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${taskId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext || "bin"}`;
  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { cacheControl: "3600", upsert: false });
  if (upErr) throw upErr;

  const { error: dbErr } = await (supabase as any).from("task_attachments").insert({
    roadmap_item_id: taskId,
    uploaded_by: userId,
    storage_path: path,
    file_name: file.name,
    mime_type: file.type,
    size_bytes: file.size,
  });
  if (dbErr) throw dbErr;
}
