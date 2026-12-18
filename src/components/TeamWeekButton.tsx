import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { ProgressRing, TeamWeekPanel } from "@/components/TeamWeekPanel";
import { useAuth } from "@/contexts/AuthContext";
import { fetchUnseenReactions, type ReceivedReaction } from "@/lib/reactions";
import { fetchTeamWeek, progressOf } from "@/lib/team-week";

const NONE: ReceivedReaction[] = [];

/**
 * Botão flutuante "Semana do time" (para todo mundo): mostra quantas atividades do planning
 * em andamento já foram concluídas e abre o painel com todas elas.
 */
export function TeamWeekButton() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { user } = useAuth();
  const { data: week } = useQuery({
    queryKey: ["team-week", null],
    queryFn: () => fetchTeamWeek(null),
    staleTime: 60_000,
    refetchInterval: open ? 60_000 : 5 * 60_000,
    retry: false,
    meta: { silent: true },
  });

  // Reações que chegaram e ainda não vi: o número aparece no botão e a animação toca ao abrir.
  const { data: unseen = NONE } = useQuery({
    queryKey: ["reactions", "unseen", user?.id],
    queryFn: fetchUnseenReactions,
    enabled: !!user,
    // Sem a migration das reações a função não existe: não adianta insistir.
    refetchInterval: (q) => (q.state.status === "error" ? false : open ? 20_000 : 60_000),
    retry: false,
    meta: { silent: true },
  });
  const received = unseen.length ? `. Você recebeu ${unseen.length} ${unseen.length === 1 ? "reação" : "reações"}` : "";

  // No /planning o Admin já vê tudo e a barra de ações da mesa ocupa o rodapé.
  if (!week || pathname.startsWith("/planning")) return null;
  const p = progressOf(week.tasks);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-tour="team-week"
        className="no-print fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-full border bg-card py-1.5 pl-2 pr-3.5 text-sm shadow-lg transition-colors hover:border-primary/50 hover:bg-muted"
        title="Ver todas as atividades da semana e o andamento"
        aria-label={`Semana do time: ${p.done} de ${p.total} atividades concluídas${received}`}
      >
        <ProgressRing percent={p.percent} size={26} />
        <span className="hidden font-medium sm:inline">Semana do time</span>
        <span className="tabular-nums text-muted-foreground">
          {p.done}/{p.total}
        </span>
        {unseen.length > 0 && (
          <span
            aria-hidden
            className="absolute -right-1 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold tabular-nums text-primary-foreground motion-safe:animate-bounce"
          >
            {unseen.length > 9 ? "9+" : unseen.length}
          </span>
        )}
      </button>
      <TeamWeekPanel open={open} onOpenChange={setOpen} current={week} unseen={unseen} />
    </>
  );
}
