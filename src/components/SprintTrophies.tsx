import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useProfileMap } from "@/hooks/useProfiles";
import {
  computeTrophies,
  type TrophyCompletion,
  type TrophyTask,
} from "@/lib/sprint-trophies";

const shortName = (email?: string | null) => (email ? email.split("@")[0] : "Alguém do time");

/** Cartão de premiação bem-humorado de uma sprint, aberto ao concluí-la ou pelo botão "Troféus". */
export function SprintTrophies({
  sprint,
  onOpenChange,
}: {
  sprint: { id: string; title: string } | null;
  onOpenChange: (open: boolean) => void;
}) {
  const profileMap = useProfileMap();
  const sprintId = sprint?.id;

  const { data, isLoading } = useQuery({
    queryKey: ["sprint-trophies", sprintId],
    enabled: !!sprintId,
    queryFn: async () => {
      const { data: tasks, error } = await supabase
        .from("roadmap_items")
        .select(
          "id, title, status, priority, difficulty_level, task_type, assignee_id, user_id, actual_hours, depends_on_task_id, created_at, updated_at"
        )
        .eq("sprint_id", sprintId!);
      if (error) throw error;

      const ids = (tasks ?? []).map((t) => t.id);
      let completions: TrophyCompletion[] = [];
      if (ids.length > 0) {
        const { data: rows, error: actErr } = await supabase
          .from("roadmap_item_activity")
          .select("roadmap_item_id, user_id, created_at")
          .eq("action", "status_change")
          .eq("to_value", "done")
          .in("roadmap_item_id", ids);
        if (actErr) throw actErr;
        completions = (rows ?? []) as TrophyCompletion[];
      }
      return { tasks: (tasks ?? []) as TrophyTask[], completions };
    },
  });

  const trophies = useMemo(
    () => (data ? computeTrophies(data.tasks, data.completions) : []),
    [data]
  );

  // Abre mostrando só os destaques; o resto aparece se a pessoa pedir.
  const HIGHLIGHTS = 3;
  const [showAll, setShowAll] = useState(false);
  useEffect(() => setShowAll(false), [sprintId]);
  const visible = showAll ? trophies : trophies.slice(0, HIGHLIGHTS);

  return (
    <Dialog open={!!sprint} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] gap-3 sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Troféus da sprint</DialogTitle>
          <DialogDescription>{sprint?.title}</DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12 rounded-lg" />
            ))}
          </div>
        ) : trophies.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nenhum troféu desta vez: a sprint terminou sem tarefas concluídas.
          </p>
        ) : (
          <>
            <ul className="divide-y divide-border">
              {visible.map((t) => {
                const Icon = t.icon;
                return (
                  <li key={t.id} className="flex items-start gap-3 py-2.5">
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <p className="break-words text-sm">
                        <span className="font-semibold">{shortName(profileMap.get(t.winnerId))}</span>
                        <span className="text-muted-foreground"> · {t.title}</span>
                      </p>
                      <p className="break-words text-xs text-muted-foreground">{t.reason}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
            {trophies.length > HIGHLIGHTS && (
              <Button
                variant="ghost"
                size="sm"
                className="justify-self-start text-muted-foreground hover:bg-primary/10 hover:text-primary"
                onClick={() => setShowAll((v) => !v)}
              >
                {showAll ? "Mostrar só os destaques" : `Ver todos os ${trophies.length} troféus`}
              </Button>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
