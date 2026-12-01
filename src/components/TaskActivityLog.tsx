import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useProfileMap } from "@/hooks/useProfiles";
import { TaskEventText } from "@/components/TaskEventText";
import { fetchTaskEvents, type TaskEvent } from "@/lib/task-events";

function initials(name?: string | null) {
  if (!name) return "SY";
  return name.split("@")[0].slice(0, 2).toUpperCase();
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

const timeLabel = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

/**
 * Banco sem a migration das movimentações: usa o histórico antigo (criação e troca de
 * coluna), no mesmo formato.
 */
async function fetchLegacy(taskId: string): Promise<TaskEvent[]> {
  const { data, error } = await supabase
    .from("roadmap_item_activity")
    .select("*")
    .eq("roadmap_item_id", taskId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((a) => ({
    id: a.id,
    roadmap_item_id: a.roadmap_item_id,
    created_at: a.created_at,
    user_id: a.user_id,
    event_type: a.action === "created" ? "created" : "status",
    from_value: a.from_value,
    to_value: a.to_value,
    from_label: null,
    to_label: null,
    justification: null,
    project_id: null,
    sprint_id: null,
    task_title: null,
    task_number: null,
    source: a.user_id ? "app" : "sistema",
  }));
}

/** Histórico da tarefa: tudo o que mudou nela, com quem, quando e por quê. */
export function TaskActivityLog({ taskId }: { taskId: string }) {
  const profileMap = useProfileMap();

  const { data: events = [], isLoading } = useQuery({
    queryKey: ["task-events", "item", taskId],
    queryFn: async () => {
      try {
        return await fetchTaskEvents({ itemId: taskId });
      } catch {
        return fetchLegacy(taskId);
      }
    },
    enabled: !!taskId,
  });

  const groups = events.reduce<Record<string, TaskEvent[]>>((acc, e) => {
    const key = dayLabel(new Date(e.created_at));
    (acc[key] ??= []).push(e);
    return acc;
  }, {});

  return (
    <section className="rounded-xl border border-border/60 bg-muted/20 p-4">
      <h4 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-foreground">
        <History className="h-3.5 w-3.5" /> Histórico
      </h4>
      <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
        {isLoading && <p className="text-xs text-muted-foreground">Carregando...</p>}
        {!isLoading && events.length === 0 && <p className="text-xs text-muted-foreground">Sem registros ainda.</p>}
        {Object.entries(groups).map(([day, rows]) => (
          <div key={day}>
            <p className="mb-1.5 text-xs font-semibold text-muted-foreground">{day}</p>
            <div className="space-y-2.5">
              {rows.map((e) => {
                const name = e.user_id ? profileMap.get(e.user_id) ?? null : null;
                const who = name ? name.split("@")[0] : e.source === "sistema" ? "Sistema / IA" : "Alguém";
                return (
                  <div key={e.id} className="flex items-start gap-2">
                    <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                      {initials(name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <TaskEventText event={e} who={who} />
                      <p className="text-xs text-muted-foreground">{timeLabel(new Date(e.created_at))}</p>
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
