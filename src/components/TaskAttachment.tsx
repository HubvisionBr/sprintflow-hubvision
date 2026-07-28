import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Paperclip, Upload, Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { notifyError } from "@/lib/errors";

interface TaskAttachmentProps {
  taskId: string;
  attachmentPath: string | null;
  canEdit: boolean;
  onUpdated: (newPath: string | null) => void;
}

const BUCKET = "task-attachments";

export function TaskAttachment({ taskId, attachmentPath, canEdit, onUpdated }: TaskAttachmentProps) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    if (!attachmentPath) {
      setSignedUrl(null);
      return;
    }
    supabase.storage
      .from(BUCKET)
      .createSignedUrl(attachmentPath, 3600)
      .then(({ data }) => {
        if (active) setSignedUrl(data?.signedUrl ?? null);
      });
    return () => {
      active = false;
    };
  }, [attachmentPath]);

  const handleFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Selecione um arquivo de imagem.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Imagem muito grande (máx 10MB).");
      return;
    }
    setUploading(true);
    try {
      // Remove anterior se existir
      if (attachmentPath) {
        await supabase.storage.from(BUCKET).remove([attachmentPath]);
      }
      const ext = file.name.split(".").pop() || "png";
      const path = `${taskId}/${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from(BUCKET)
        .upload(path, file, { cacheControl: "3600", upsert: false });
      if (upErr) throw upErr;
      const { error: dbErr } = await supabase
        .from("roadmap_items")
        .update({ attachment_path: path })
        .eq("id", taskId);
      if (dbErr) throw dbErr;
      onUpdated(path);
      toast.success("Imagem anexada!");
    } catch (err) {
      notifyError(err, "Falha ao enviar imagem.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleRemove = async () => {
    if (!attachmentPath) return;
    setRemoving(true);
    try {
      await supabase.storage.from(BUCKET).remove([attachmentPath]);
      const { error } = await supabase
        .from("roadmap_items")
        .update({ attachment_path: null })
        .eq("id", taskId);
      if (error) throw error;
      onUpdated(null);
      toast.success("Anexo removido.");
    } catch (err) {
      notifyError(err, "Falha ao remover.");
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <h4 className="text-sm font-semibold text-muted-foreground flex items-center gap-1.5">
          <Paperclip className="h-3.5 w-3.5" /> Anexo
        </h4>
        {canEdit && (
          <div className="flex items-center gap-1">
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span className="ml-1 text-xs">
                {attachmentPath ? "Trocar" : "Enviar imagem"}
              </span>
            </Button>
            {attachmentPath && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-destructive hover:text-destructive"
                disabled={removing}
                onClick={handleRemove}
              >
                {removing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
              </Button>
            )}
          </div>
        )}
      </div>
      {attachmentPath ? (
        signedUrl ? (
          <a href={signedUrl} target="_blank" rel="noreferrer" className="block">
            <img
              src={signedUrl}
              alt="Anexo da tarefa"
              className="max-h-64 w-full object-contain rounded-lg border border-border/50 bg-muted/20"
            />
          </a>
        ) : (
          <div className="h-32 rounded-lg border border-border/50 bg-muted/20 animate-pulse" />
        )
      ) : (
        <p className="text-xs text-muted-foreground bg-muted/20 p-3 rounded-lg border border-border/50">
          Nenhuma imagem anexada.
        </p>
      )}
    </div>
  );
}
