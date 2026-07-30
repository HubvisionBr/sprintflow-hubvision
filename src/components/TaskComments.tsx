import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useProfileMap } from "@/hooks/useProfiles";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MessageSquare, Trash2, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { notifyError } from "@/lib/errors";
import { commentSchema, firstZodMessage, COMMENT_MAX } from "@/lib/validation";

interface Comment {
  id: string;
  author_id: string;
  body: string;
  created_at: string;
}

function initials(email?: string | null) {
  if (!email) return "??";
  const base = email.split("@")[0];
  return base.slice(0, 2).toUpperCase();
}

function fmt(d: string) {
  return new Date(d).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function TaskComments({ taskId }: { taskId: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const profileMap = useProfileMap();
  const [body, setBody] = useState("");

  const { data: comments = [], isLoading } = useQuery({
    queryKey: ["task-comments", taskId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("task_comments")
        .select("*")
        .eq("roadmap_item_id", taskId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Comment[];
    },
    enabled: !!taskId,
  });

  const addMutation = useMutation({
    mutationFn: async (text: string) => {
      if (!user?.id) throw new Error("Sua sessão expirou. Entre novamente.");
      const parsed = commentSchema.safeParse(text);
      if (!parsed.success) throw new Error(firstZodMessage(parsed.error, "Comentário inválido."));
      const { error } = await (supabase as any).from("task_comments").insert({
        roadmap_item_id: taskId,
        author_id: user.id,
        body: parsed.data,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setBody("");
      qc.invalidateQueries({ queryKey: ["task-comments", taskId] });
    },
    onError: (err) => notifyError(err, "Não foi possível enviar o comentário."),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("task_comments").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["task-comments", taskId] }),
    onError: (err) => notifyError(err),
  });

  return (
    <section className="rounded-xl border border-border/60 bg-muted/20 p-4">
      <h4 className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/80">
        <MessageSquare className="h-3.5 w-3.5" /> Comentários ({comments.length})
      </h4>

      <div className="space-y-3 mb-3 max-h-56 overflow-y-auto">
        {isLoading && <p className="text-xs text-muted-foreground">Carregando...</p>}
        {!isLoading && comments.length === 0 && (
          <p className="text-sm text-muted-foreground/70">
            Nenhum comentário ainda. Seja o primeiro a comentar.
          </p>
        )}
        {comments.map((c) => {
          const email = profileMap.get(c.author_id);
          const mine = c.author_id === user?.id;
          return (
            <div key={c.id} className="flex gap-2">
              <div className="h-8 w-8 shrink-0 rounded-full bg-primary/15 text-primary text-xs font-semibold flex items-center justify-center">
                {initials(email)}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-medium truncate">{email ?? "Usuário"}</span>
                  <span className="text-[10px] text-muted-foreground">{fmt(c.created_at)}</span>
                  {mine && (
                    <button
                      onClick={() => deleteMutation.mutate(c.id)}
                      className="text-muted-foreground hover:text-destructive transition-colors"
                      aria-label="Excluir comentário"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
                <p className="mt-1 whitespace-pre-wrap break-words rounded-lg border border-border/50 bg-background px-3 py-2 text-[15px] leading-relaxed">
                  {c.body}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex gap-2 items-end">
        <Textarea
          value={body}
          maxLength={COMMENT_MAX}
          onChange={(e) => setBody(e.target.value.slice(0, COMMENT_MAX))}
          placeholder="Escreva um comentário..."
          rows={2}
          className="resize-none rounded-lg border-border/70 bg-background shadow-none transition-all duration-200 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25 focus-visible:ring-offset-0"
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              (e.metaKey || e.ctrlKey) &&
              body.trim() &&
              !addMutation.isPending
            ) {
              addMutation.mutate(body.trim());
            }
          }}
        />
        <Button
          size="icon"
          disabled={!body.trim() || addMutation.isPending}
          onClick={() => addMutation.mutate(body.trim())}
          aria-label="Enviar comentário"
          className="rounded-lg transition-all duration-200 hover:shadow-md hover:shadow-primary/20"
        >
          {addMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </Button>
      </div>
      <div className="flex items-center justify-between mt-1">
        <p className="text-[10px] text-muted-foreground">Dica: Ctrl/⌘ + Enter para enviar</p>
        <p className="text-[10px] text-muted-foreground">
          {body.length}/{COMMENT_MAX}
        </p>
      </div>
    </section>
  );
}
