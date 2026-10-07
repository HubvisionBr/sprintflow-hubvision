import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ListChecks, FolderKanban, CheckCircle2, ChevronDown, ChevronUp } from "lucide-react";
import { statusLabels, statusBadgeColors, priorityColors, priorityLabels, TypeBadge } from "@/lib/task-constants";

interface PendingTask {
  id: string;
  title: string;
  status: string;
  priority: string;
  task_type: string | null;
  due_date: string | null;
  project_id: string | null;
  sprint_id: string | null;
  projects: { id: string; name: string; status: string | null } | null;
}

/** Consulta compartilhada: o Dashboard já a dispara ao abrir, então o painel abre com os dados prontos. */
export const pendingTasksQuery = (userId?: string) => ({
  queryKey: ["my-pending-tasks", userId],
  enabled: !!userId,
  queryFn: async () => {
    const { data, error } = await supabase
      .from("roadmap_items")
      .select("id, title, status, priority, task_type, due_date, project_id, sprint_id, projects(id, name, status)")
      .eq("assignee_id", userId!)
      .neq("status", "done")
      .order("due_date", { ascending: true, nullsFirst: false });
    if (error) throw error;
    return (data ?? []) as unknown as PendingTask[];
  },
});

export function MyPendingTasks() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const { data: tasks = [], isLoading } = useQuery(pendingTasksQuery(user?.id));

  const groups = useMemo(() => {
    const map = new Map<string, { name: string; projectId: string | null; items: PendingTask[] }>();
    for (const t of tasks) {
      const key = t.projects?.id ?? "none";
      if (!map.has(key)) {
        map.set(key, {
          name: t.projects?.name ?? "Sem projeto",
          projectId: t.projects?.id ?? null,
          items: [],
        });
      }
      map.get(key)!.items.push(t);
    }
    return Array.from(map.values()).sort((a, b) => b.items.length - a.items.length);
  }, [tasks]);

  if (isLoading) {
    return <p className="mb-10 text-sm text-muted-foreground animate-fade-in">Carregando pendências...</p>;
  }

  return (
    <section className="mb-10 animate-fade-in">
      <div className="flex items-center gap-2 mb-4">
        <ListChecks className="h-5 w-5 text-primary" />
        <h2 className="font-display text-xl font-bold tracking-tight">Pendências</h2>
        {tasks.length > 0 && (
          <span className="rounded-full bg-primary/10 text-primary px-2 py-0.5 text-xs font-semibold">
            {tasks.length}
          </span>
        )}
      </div>

      {tasks.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex items-center gap-3 py-8 justify-center text-muted-foreground text-sm">
            <CheckCircle2 className="h-5 w-5 text-primary" />
            Nenhuma tarefa pendente atribuída a você. Bom trabalho!
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => (
            <Card key={g.projectId ?? "none"} className="flex flex-col">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center justify-between gap-2 text-sm">
                  <button
                    type="button"
                    disabled={!g.projectId}
                    onClick={() => g.projectId && navigate(`/sprints?project=${g.projectId}`)}
                    className="flex items-center gap-2 min-w-0 text-left hover:text-primary transition-colors disabled:cursor-default"
                  >
                    <FolderKanban className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="truncate font-semibold">{g.name}</span>
                  </button>
                  <Badge variant="secondary" className="shrink-0">{g.items.length}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 pt-0">
                {g.items.slice(0, expanded.has(g.projectId ?? "none") ? undefined : 5).map((t) => (
                  <div
                    key={t.id}
                    className="rounded-lg border border-border/60 bg-muted/20 px-3 py-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium leading-snug break-words">{t.title}</p>
                      <TypeBadge type={t.task_type} />
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusBadgeColors[t.status] ?? ""}`}>
                        {statusLabels[t.status] ?? t.status}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${priorityColors[t.priority] ?? ""}`}>
                        {priorityLabels[t.priority] ?? t.priority}
                      </span>
                      {t.due_date && (
                        <span className="text-xs text-muted-foreground">
                          {new Date(t.due_date).toLocaleDateString("pt-BR")}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
                {g.items.length > 5 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full h-8 text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      const key = g.projectId ?? "none";
                      setExpanded((prev) => {
                        const next = new Set(prev);
                        if (next.has(key)) next.delete(key);
                        else next.add(key);
                        return next;
                      });
                    }}
                  >
                    {expanded.has(g.projectId ?? "none") ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5 mr-1" /> Mostrar menos
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5 mr-1" /> Mostrar mais ({g.items.length - 5})
                      </>
                    )}
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
