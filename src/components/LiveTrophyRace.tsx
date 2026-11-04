import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Swords } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useProfileMap } from "@/hooks/useProfiles";
import { cn } from "@/lib/utils";
import { CLOSING_TROPHIES, computeTrophies, type TrophyTask } from "@/lib/sprint-trophies";
import { fetchCompletions, shortName } from "@/lib/trophy-data";

/**
 * Disputa da sprint em andamento: quem levaria cada título se a sprint fechasse agora,
 * e quem vem logo atrás. Usa as tarefas que o quadro já carregou, então acompanha cada
 * card movido sem esperar nova consulta.
 */
export function LiveTrophyRace({
  sprintId,
  tasks,
  currentUserId,
}: {
  sprintId: string;
  tasks: TrophyTask[];
  currentUserId: string | undefined;
}) {
  const profileMap = useProfileMap();
  const doneIds = useMemo(
    () => tasks.filter((t) => t.status === "done").map((t) => t.id).sort(),
    [tasks]
  );

  const { data: completions = [] } = useQuery({
    queryKey: ["sprint-completions", sprintId, doneIds.join(",")],
    queryFn: () => fetchCompletions(doneIds),
    enabled: doneIds.length > 0,
    staleTime: 60_000,
  });

  const race = useMemo(
    () => computeTrophies(tasks, completions).filter((t) => !CLOSING_TROPHIES.has(t.id)),
    [tasks, completions]
  );
  const leading = race.filter((t) => t.winnerId === currentUserId).length;
  const nameOf = (id: string) => (id === currentUserId ? "Você" : shortName(profileMap.get(id)));

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline">
          <Swords className="mr-2 h-4 w-4" /> Disputa
          {leading > 0 && (
            <span
              className="ml-2 font-semibold tabular-nums text-primary"
              aria-label={`Você lidera ${leading} títulos`}
            >
              {leading}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[calc(100vw-2rem)] p-0 sm:w-96">
        <div className="border-b border-border px-4 py-3">
          <p className="font-semibold">Disputa ao vivo</p>
          <p className="text-xs text-muted-foreground">
            Quem leva cada título se a sprint fechasse agora.
            {leading > 0 && ` Você lidera ${leading}.`}
          </p>
        </div>
        {race.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">
            Ninguém pontuou ainda. A primeira tarefa concluída abre a disputa.
          </p>
        ) : (
          <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto">
            {race.map((t) => {
              const Icon = t.icon;
              const isMe = t.winnerId === currentUserId;
              const fmt = t.formatScore;
              let detail = t.reason;
              if (fmt && t.score != null) {
                detail = !t.runnerUp
                  ? `${fmt(t.score)} · ninguém na cola ainda`
                  : t.runnerUp.score === t.score
                    ? `${fmt(t.score)} · empatado com ${nameOf(t.runnerUp.id)}`
                    : `${fmt(t.score)} · ${nameOf(t.runnerUp.id)} vem atrás com ${fmt(t.runnerUp.score)}`;
              }
              return (
                <li key={t.id} className={cn("flex items-start gap-3 px-4 py-2.5", isMe && "bg-primary/5")}>
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="break-words text-sm">
                      <span className="font-semibold">{t.title}</span>
                      <span className="text-muted-foreground"> · {nameOf(t.winnerId)}</span>
                    </p>
                    <p className="break-words text-xs text-muted-foreground">{detail}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
