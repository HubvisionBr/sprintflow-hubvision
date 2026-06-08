import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useProfileMap } from "@/hooks/useProfiles";
import { History, ArrowRight, Plus } from "lucide-react";

interface ActivityRow {
  id: string;
  user_id: string | null;
  action: string;
  from_value: string | null;
  to_value: string | null;
  created_at: string;
}

const statusLabels: Record<string, string> = {
  backlog: "Backlog",
  todo: "A Fazer",
  in_progress: "Em Progresso",
  review: "Em Revisão",
  done: "Concluído",
};

function fmt(d: string) {
  return new Date(d).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function TaskActivityLog({ taskId }: { taskId: string }) {
  const profileMap = useProfileMap();

  const { data: activities = [], isLoading } = useQuery({
    queryKey: ["task-activity", taskId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("roadmap_item_activity")
        .select("*")
        .eq("roadmap_item_id", taskId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as ActivityRow[];
    },
    enabled: !!taskId,
  });

  return (
    <div>
      <h4 className="text-sm font-semibold text-muted-foreground mb-1.5 flex items-center gap-1.5">
        <History className="h-4 w-4" /> Histórico
      </h4>
      <div className="bg-muted/20 p-3 rounded-lg border border-border/50 max-h-48 overflow-y-auto space-y-2">
        {isLoading && <p className="text-xs text-muted-foreground">Carregando...</p>}
        {!isLoading && activities.length === 0 && (
          <p className="text-xs text-muted-foreground">Sem registros ainda.</p>
        )}
        {activities.map((a) => {
          const who = a.user_id ? profileMap.get(a.user_id) ?? "Usuário" : "Sistema";
          return (
            <div key={a.id} className="text-xs flex items-start gap-2">
              <div className="mt-0.5 text-primary/70">
                {a.action === "created" ? (
                  <Plus className="h-3.5 w-3.5" />
                ) : (
                  <ArrowRight className="h-3.5 w-3.5" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="break-words">
                  <span className="font-medium">{who}</span>{" "}
                  {a.action === "created" ? (
                    <>
                      criou a tarefa em{" "}
                      <span className="font-medium">{statusLabels[a.to_value ?? ""] ?? a.to_value}</span>
                    </>
                  ) : (
                    <>
                      moveu de{" "}
                      <span className="font-medium">{statusLabels[a.from_value ?? ""] ?? a.from_value}</span>{" "}
                      para{" "}
                      <span className="font-medium">{statusLabels[a.to_value ?? ""] ?? a.to_value}</span>
                    </>
                  )}
                </p>
                <p className="text-muted-foreground">{fmt(a.created_at)}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
