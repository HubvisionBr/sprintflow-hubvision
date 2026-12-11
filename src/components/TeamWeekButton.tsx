import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { ProgressRing, TeamWeekPanel } from "@/components/TeamWeekPanel";
import { fetchTeamWeek, progressOf } from "@/lib/team-week";

/**
 * Botão flutuante "Semana do time" (para todo mundo): mostra quantas atividades do planning
 * em andamento já foram concluídas e abre o painel com todas elas.
 */
export function TeamWeekButton() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { data: week } = useQuery({
    queryKey: ["team-week", null],
    queryFn: () => fetchTeamWeek(null),
    staleTime: 60_000,
    refetchInterval: open ? 60_000 : 5 * 60_000,
    retry: false,
    meta: { silent: true },
  });

  // No /planning o Admin já vê tudo e a barra de ações da mesa ocupa o rodapé.
  if (!week || pathname.startsWith("/planning")) return null;
  const p = progressOf(week.tasks);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="no-print fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-full border bg-card py-1.5 pl-2 pr-3.5 text-sm shadow-lg transition-colors hover:border-primary/50 hover:bg-muted"
        title="Ver todas as atividades da semana e o andamento"
        aria-label={`Semana do time: ${p.done} de ${p.total} atividades concluídas`}
      >
        <ProgressRing percent={p.percent} size={26} />
        <span className="hidden font-medium sm:inline">Semana do time</span>
        <span className="tabular-nums text-muted-foreground">
          {p.done}/{p.total}
        </span>
      </button>
      <TeamWeekPanel open={open} onOpenChange={setOpen} current={week} />
    </>
  );
}
