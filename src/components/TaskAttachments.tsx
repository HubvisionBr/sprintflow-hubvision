import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Paperclip, Upload, Trash2, Loader2, Maximize2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { notifyError } from "@/lib/errors";
import { validateAttachment } from "@/lib/validation";

const BUCKET = "task-attachments";

interface Attachment {
  id: string;
  roadmap_item_id: string;
  uploaded_by: string;
  storage_path: string;
  file_name: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
}

function AttachmentThumb({
  att,
  canDelete,
  onDelete,
  onOpen,
}: {
  att: Attachment;
  canDelete: boolean;
  onDelete: () => void;
  onOpen: (url: string) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    supabase.storage
      .from(BUCKET)
      .createSignedUrl(att.storage_path, 3600)
      .then(({ data }) => {
        if (active) setUrl(data?.signedUrl ?? null);
      });
    return () => {
      active = false;
    };
  }, [att.storage_path]);

  const isImage = (att.mime_type ?? "").startsWith("image/");

  return (
    <div className="group relative rounded-lg border border-border/50 bg-muted/20 overflow-hidden aspect-square">
      {url && isImage ? (
        <img src={url} alt={att.file_name ?? "Anexo"} className="size-full object-cover" />
      ) : (
        <div className="size-full flex items-center justify-center text-xs text-muted-foreground p-2 text-center break-all">
          {att.file_name ?? "Arquivo"}
        </div>
      )}
      <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1">
        {url && (
          <Button
            size="icon"
            variant="secondary"
            className="h-7 w-7"
            onClick={() => onOpen(url)}
            aria-label="Abrir em tela cheia"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </Button>
        )}
        {canDelete && (
          <Button
            size="icon"
            variant="destructive"
            className="h-7 w-7"
            onClick={onDelete}
            aria-label="Remover anexo"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
}

export function TaskAttachments({
  taskId,
  canEdit,
}: {
  taskId: string;
  canEdit: boolean;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);

  const { data: attachments = [] } = useQuery({
    queryKey: ["task-attachments", taskId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("task_attachments")
        .select("*")
        .eq("roadmap_item_id", taskId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Attachment[];
    },
    enabled: !!taskId,
  });

  const handleFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    setUploading(true);
    try {
      if (!user?.id) throw new Error("Sua sessão expirou. Entre novamente.");
      for (const file of list) {
        const problem = validateAttachment(file);
        if (problem) {
          toast.error(problem);
          continue;
        }
        const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
        const path = `${taskId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext || "bin"}`;
        const { error: upErr } = await supabase.storage
          .from(BUCKET)
          .upload(path, file, { cacheControl: "3600", upsert: false });
        if (upErr) throw upErr;
        const { error: dbErr } = await (supabase as any).from("task_attachments").insert({
          roadmap_item_id: taskId,
          uploaded_by: user.id,
          storage_path: path,
          file_name: file.name,
          mime_type: file.type,
          size_bytes: file.size,
        });
        if (dbErr) throw dbErr;
      }
      qc.invalidateQueries({ queryKey: ["task-attachments", taskId] });
      toast.success("Anexos enviados!");
    } catch (err) {
      notifyError(err, "Falha ao enviar.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const removeMutation = useMutation({
    mutationFn: async (att: Attachment) => {
      await supabase.storage.from(BUCKET).remove([att.storage_path]);
      const { error } = await (supabase as any).from("task_attachments").delete().eq("id", att.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["task-attachments", taskId] });
      toast.success("Anexo removido.");
    },
    onError: (err) => notifyError(err),
  });

  const showDropzone = canEdit && (dragOver || uploading || attachments.length === 0);

  return (
    <section
      className="rounded-xl border border-border/60 bg-muted/20 p-4 transition-colors duration-200"
      onDragOver={
        canEdit
          ? (e) => {
              e.preventDefault();
              setDragOver(true);
            }
          : undefined
      }
      onDragLeave={canEdit ? () => setDragOver(false) : undefined}
      onDrop={
        canEdit
          ? (e) => {
              e.preventDefault();
              setDragOver(false);
              if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
            }
          : undefined
      }
    >
      <header className="mb-3 flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/80">
          <Paperclip className="h-3.5 w-3.5" /> Anexos ({attachments.length})
        </h4>
        {canEdit && attachments.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-xs transition-colors duration-200"
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="h-3 w-3" /> Adicionar arquivo
          </Button>
        )}
      </header>

      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => e.target.files && handleFiles(e.target.files)}
      />

      {showDropzone && (
        <div
          onClick={() => inputRef.current?.click()}
          className={cn(
            "mb-2 cursor-pointer rounded-lg border border-dashed p-4 text-center transition-all duration-200",
            dragOver
              ? "border-primary bg-primary/5"
              : "border-border/60 hover:border-primary/50 hover:bg-background/60"
          )}
        >
          {uploading ? (
            <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Enviando...
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1 text-muted-foreground">
              <Upload className="h-4 w-4" />
              <p className="text-xs">
                <span className="font-medium text-foreground">Arraste arquivos</span> ou clique para enviar
              </p>
              <p className="text-[10px]">Máx. 10MB por arquivo</p>
            </div>
          )}
        </div>
      )}

      {attachments.length > 0 ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {attachments.map((att) => (
            <AttachmentThumb
              key={att.id}
              att={att}
              canDelete={canEdit && att.uploaded_by === user?.id}
              onDelete={() => removeMutation.mutate(att)}
              onOpen={setLightbox}
            />
          ))}
        </div>
      ) : (
        !canEdit && (
          <p className="text-sm text-muted-foreground/70">Nenhum arquivo anexado.</p>
        )
      )}

      {lightbox && (
        <div
          className="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <img src={lightbox} alt="Anexo" className="max-h-full max-w-full object-contain rounded-lg" />
        </div>
      )}
    </section>
  );
}
