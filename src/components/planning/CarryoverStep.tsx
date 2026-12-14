import { useEffect, useMemo, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, CalendarCheck, Inbox, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { UserAvatar } from "@/components/UserAvatar";
import { supabase } from "@/integrations/supabase/client";
import { profileLabel } from "@/hooks/useProfiles";
import { notifyError } from "@/lib/errors";
import { planningLabel, syncCarryover, updateDraft, updateDrafts, type PlanningDraft } from "@/lib/planning";
import { statusBadgeColors, statusLabels } from "@/lib/task-constants";
import { cn } from "@/lib/utils";
import { formatMinutes } from "@/lib/work-time";
import type { PlanningData } from "@/components/planning/planning-context";

/**
 * Etapa "Semana anterior": o que não foi concluído na semana passada, por pessoa.
 * Cada tarefa vem para esta semana (padrão) ou volta para o backlog do projeto.
 */
export function CarryoverStep({
  data,
  previousWeekStart,
  previousWeekEnd,
  onEdit,
}: {
  data: PlanningData;
  previousWeekStart: string | null;
  previousWeekEnd?: string | null;
  onEdit: (d: PlanningDraft) => void;
}) {
  const queryClient = useQueryClient();
  const synced = useRef<string | null>(null);

  // Ao abrir a etapa, a lista é refeita com as tarefas abertas de agora.
  useEffect(() => {
    if (!data.planning.previous_planning_id || synced.current === data.planning.id) return;
    synced.current = data.planning.id;
    syncCarryover(data.planning.id)
      .then(() => queryClient.invalidateQueries({ queryKey: ["planning-drafts"] }))
      .catch(() => undefined);
  }, [data.planning.id, data.planning.previous_planning_id, queryClient]);

  const items = useMemo(() => data.drafts.filter((d) => d.kind === "carryover"), [data.drafts]);

  const { data: statuses = new Map<string, string>() } = useQuery({
    queryKey: ["planning-carryover-status", items.map((d) => d.task_id).join(",")],
    enabled: items.length > 0,
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("roadmap_items")
        .select("id, status")
        .in("id", items.map((d) => d.task_id!));
      if (error) throw error;
      return new Map((rows ?? []).map((r) => [r.id, r.status]));
    },
  });

  const groups = useMemo(() => {
    const map = new Map<string, PlanningDraft[]>();
    for (const d of items) {
      const k = d.assignee_id ?? "";
      map.set(k, [...(map.get(k) ?? []), d]);
    }
    return [...map.entries()].sort(([a], [b]) => {
      if (!a) return 1;
      if (!b) return -1;
      return profileLabel(data.profileIndex.get(a)).localeCompare(profileLabel(data.profileIndex.get(b)), "pt-BR");
    });
  }, [items, data.profileIndex]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["planning-drafts"] });
  const setOne = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: string }) => updateDraft(id, { decision }),
    onSuccess: refresh,
    onError: (e) => notifyError(e),
  });
  const setAll = useMutation({
    mutationFn: (decision: string) => updateDrafts(items.map((d) => d.id), { decision }),
    onSuccess: refresh,
    onError: (e) => notifyError(e),
  });

  if (!data.planning.previous_planning_id) {
    return (
      <Card className="flex flex-col items-center gap-3 p-10 text-center">
        <CalendarCheck className="h-8 w-8 text-muted-foreground" />
        <div>
          <p className="font-medium">Não há semana anterior</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Este é o primeiro planning. A partir do próximo, as tarefas não concluídas aparecem aqui.
          </p>
        </div>
      </Card>
    );
  }

  if (items.length === 0) {
    return (
      <Card className="flex flex-col items-center gap-3 p-10 text-center">
        <CalendarCheck className="h-8 w-8 text-success" />
        <div>
          <p className="font-medium">Tudo concluído na semana anterior</p>
          <p className="mt-1 text-sm text-muted-foreground">Nenhuma pendência {previousWeekStart ? `da semana ${planningLabel(previousWeekStart, previousWeekEnd)}` : ""}.</p>
        </div>
      </Card>
    );
  }

  const included = items.filter((d) => d.decision !== "backlog").length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">{included}</strong> de {items.length} pendências vêm para esta semana. O resto volta para o backlog
          ao finalizar.
        </p>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setAll.mutate("include")} disabled={setAll.isPending}>
            <ArrowRightLeft className="mr-1.5 h-3.5 w-3.5" /> Todas para esta semana
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setAll.mutate("backlog")} disabled={setAll.isPending}>
            <Inbox className="mr-1.5 h-3.5 w-3.5" /> Todas para o backlog
          </Button>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {groups.map(([personId, list]) => {
          const person = personId ? data.profileIndex.get(personId) : null;
          return (
            <Card key={personId || "none"} className="overflow-hidden">
              <div className="flex items-center gap-2 border-b bg-muted/30 px-3 py-2">
                {person ? <UserAvatar profile={person} className="h-6 w-6" /> : null}
                <span className="truncate text-sm font-semibold">{person ? profileLabel(person) : "Sem responsável"}</span>
                <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">{list.length}</span>
              </div>
              <ul className="divide-y">
                {list.map((d) => {
                  const status = d.task_id ? statuses.get(d.task_id) : undefined;
                  const include = d.decision !== "backlog";
                  return (
                    <li key={d.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 text-sm", !include && "bg-muted/30")}>
                      <div className="min-w-0 flex-1">
                        <p className={cn("truncate font-medium", !include && "text-muted-foreground")}>{d.title}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                          <span>{d.project_id ? data.projectName.get(d.project_id) : "Projeto"}</span>
                          {status && (
                            <span className={cn("rounded-full px-1.5 text-[11px]", statusBadgeColors[status])}>{status === "testing" ? "Em teste" : (statusLabels[status] ?? status)}</span>
                          )}
                          {d.estimated_minutes != null && <span className="tabular-nums">{formatMinutes(d.estimated_minutes)}</span>}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <div className="inline-flex rounded-md border p-0.5" role="group" aria-label={`Destino de ${d.title}`}>
                          {[
                            { v: "include", l: "Esta semana" },
                            { v: "backlog", l: "Backlog" },
                          ].map((o) => {
                            const on = (o.v === "include") === include;
                            return (
                              <button
                                key={o.v}
                                type="button"
                                aria-pressed={on}
                                onClick={() => !on && setOne.mutate({ id: d.id, decision: o.v })}
                                className={cn(
                                  "rounded px-2 py-1 text-xs font-medium transition-colors",
                                  on ? (o.v === "include" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground") : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                {o.l}
                              </button>
                            );
                          })}
                        </div>
                        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Editar pendência" onClick={() => onEdit(d)} disabled={!include}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
