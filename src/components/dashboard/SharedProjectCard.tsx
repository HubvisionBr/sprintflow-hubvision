import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ClipboardCheck, UserRound } from "lucide-react";
import { Card, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";

/**
 * Card fixo do espaço do time ("Tarefas avulsas"): atividades únicas, sem projeto. É um projeto
 * de apontamento com is_shared, do qual todo mundo participa.
 */
export function SharedProjectCard({ project }: { project: { id: string; name: string } }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: open = [], isPending } = useQuery({
    queryKey: ["log-entries", project.id, "open"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("roadmap_items")
        .select("id, assignee_id, status")
        .eq("project_id", project.id)
        .neq("status", "done");
      if (error) throw error;
      return data ?? [];
    },
    meta: { silent: true },
  });
  const mine = open.filter((t) => t.assignee_id === user?.id).length;
  const testing = open.filter((t) => t.status === "testing").length;
  const go = () => navigate(`/log?project=${project.id}`);

  return (
    <Card
      role="link"
      tabIndex={0}
      onClick={go}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          go();
        }
      }}
      className="group relative flex h-full cursor-pointer flex-col transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <CardHeader className="flex-grow pb-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <ClipboardCheck className="h-5 w-5" />
          </div>
          <CardTitle className="min-w-0 flex-1 pt-1.5 font-display text-lg leading-tight">{project.name}</CardTitle>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Atividades únicas do time, sem projeto. Crie aqui ou puxe do Backlog sem projeto.
        </p>
      </CardHeader>
      <CardFooter className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-4 text-xs text-muted-foreground">
        {isPending ? (
          <span>Carregando...</span>
        ) : open.length === 0 ? (
          <span>Nada em aberto</span>
        ) : (
          <>
            <span className="font-medium text-foreground">
              {open.length} {open.length === 1 ? "aberta" : "abertas"}
              {testing > 0 && <span className="font-normal text-muted-foreground"> · {testing} em teste</span>}
            </span>
            {mine > 0 && (
              <span className="inline-flex items-center gap-1 font-medium text-primary">
                <UserRound className="h-3.5 w-3.5" />
                {mine} com você
              </span>
            )}
          </>
        )}
      </CardFooter>
    </Card>
  );
}
