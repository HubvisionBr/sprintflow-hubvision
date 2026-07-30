import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useProfileMap } from "@/hooks/useProfiles";
import { History, ArrowRight, Plus, Pencil } from "lucide-react";

interface ActivityRow {
  id: string;
  user_id: string | null;
  action: string;
  from_value: string | null;
  to_value: string | null;
  created_at: string;
}

const statusLabels: Record<string, string> = {
  backlog: "A Fazer",
  todo: "A Fazer",
  in_progress: "Fazendo",
  testing: "Testando",
  review: "Em Revisão",
  done: "Concluído",
};

function initials(email?: string | null) {
  if (!email) return "SY";
  const base = email.split("@")[0];
  return base.slice(0, 2).toUpperCase();
}

function dayLabel(d: Date) {
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  const same = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (same(d, today)) return "Hoje";
  if (same(d, yest)) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function timeLabel(d: Date) {
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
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

  // Group by day
  const groups = activities.reduce<Record<string, ActivityRow[]>>((acc, a) => {
    const key = dayLabel(new Date(a.created_at));
    (acc[key] ??= []).push(a);
    return acc;
  }, {});

  return (
    <section className="rounded-xl border border-border/60 bg-muted/20 p-4">
      <h4 className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/80">
        <History className="h-3.5 w-3.5" /> Histórico
      </h4>
      <div className="max-h-56 space-y-3 overflow-y-auto pr-1">
        {isLoading && <p className="text-xs text-muted-foreground">Carregando...</p>}
        {!isLoading && activities.length === 0 && (
          <p className="text-xs text-muted-foreground">Sem registros ainda.</p>
        )}
        {Object.entries(groups).map(([day, rows]) => (
          <div key={day}>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
              {day}
            </p>
            <div className="relative space-y-2 before:absolute before:bottom-2 before:left-3 before:top-2 before:w-px before:bg-border/60">
              {rows.map((a) => {
                const email = a.user_id ? profileMap.get(a.user_id) : null;
                const who = email ?? "Sistema";
                const isCreate = a.action === "created";
                const isEdit = a.action === "edited";
                return (
                  <div key={a.id} className="text-xs flex items-start gap-2">
                    <div className="h-6 w-6 shrink-0 rounded-full bg-primary/15 text-primary text-[10px] font-semibold flex items-center justify-center">
                      {initials(email)}
                    </div>
                    <div className="mt-0.5 shrink-0">
                      {isCreate ? (
                        <Plus className="h-3.5 w-3.5 text-success" />
                      ) : isEdit ? (
                        <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                      ) : (
                        <ArrowRight className="h-3.5 w-3.5 text-primary" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="break-words">
                        <span className="font-medium">{who}</span>{" "}
                        {isCreate ? (
                          <>
                            criou a tarefa em{" "}
                            <span className="font-medium">{statusLabels[a.to_value ?? ""] ?? a.to_value}</span>
                          </>
                        ) : isEdit ? (
                          <>editou a tarefa</>
                        ) : (
                          <>
                            moveu de{" "}
                            <span className="font-medium">
                              {statusLabels[a.from_value ?? ""] ?? a.from_value}
                            </span>{" "}
                            para{" "}
                            <span className="font-medium">
                              {statusLabels[a.to_value ?? ""] ?? a.to_value}
                            </span>
                          </>
                        )}
                      </p>
                      <p className="text-muted-foreground text-[10px]">{timeLabel(new Date(a.created_at))}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
